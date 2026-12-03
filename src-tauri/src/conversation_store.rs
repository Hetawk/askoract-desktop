use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConversationTurnRecord {
    pub id: String,
    pub user_text: String,
    pub feedback: String,
    pub model: String,
    pub mode: String,
    pub created_at: i64,
}

pub struct ConversationStore {
    conn: Mutex<Connection>,
}

impl ConversationStore {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|err| err.to_string())?;
        }
        let conn = Connection::open(path).map_err(|err| err.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS conversation_turns (
               id TEXT PRIMARY KEY NOT NULL,
               user_text TEXT NOT NULL,
               feedback TEXT NOT NULL,
               model TEXT NOT NULL DEFAULT '',
               mode TEXT NOT NULL DEFAULT 'wake',
               created_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_conversation_turns_created_at
               ON conversation_turns(created_at);",
        )
        .map_err(|err| err.to_string())?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn list(&self) -> Result<Vec<ConversationTurnRecord>, String> {
        let conn = self.conn.lock().map_err(|_| "store_lock_poisoned")?;
        let mut stmt = conn
            .prepare(
                "SELECT id, user_text, feedback, model, mode, created_at
                 FROM conversation_turns
                 ORDER BY created_at ASC, id ASC",
            )
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ConversationTurnRecord {
                    id: row.get(0)?,
                    user_text: row.get(1)?,
                    feedback: row.get(2)?,
                    model: row.get(3)?,
                    mode: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|err| err.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|err| err.to_string())?);
        }
        Ok(out)
    }

    fn save(&self, turn: &ConversationTurnRecord) -> Result<(), String> {
        let id = turn.id.trim();
        let user_text = turn.user_text.trim();
        let feedback = turn.feedback.trim();
        if id.is_empty() || user_text.is_empty() || feedback.is_empty() {
            return Err("invalid_turn".into());
        }
        let conn = self.conn.lock().map_err(|_| "store_lock_poisoned")?;
        conn.execute(
            "INSERT INTO conversation_turns (id, user_text, feedback, model, mode, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               user_text=excluded.user_text,
               feedback=excluded.feedback,
               model=excluded.model,
               mode=excluded.mode,
               created_at=excluded.created_at",
            params![
                id,
                user_text,
                feedback,
                turn.model.trim(),
                if turn.mode.trim().is_empty() {
                    "wake"
                } else {
                    turn.mode.trim()
                },
                turn.created_at,
            ],
        )
        .map_err(|err| err.to_string())?;
        Ok(())
    }

    fn clear(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "store_lock_poisoned")?;
        conn.execute("DELETE FROM conversation_turns", [])
            .map_err(|err| err.to_string())?;
        Ok(())
    }
}

pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| err.to_string())?;
    Ok(dir.join("conversation_turns.db"))
}

pub fn init_store(app: &AppHandle) -> Result<ConversationStore, String> {
    ConversationStore::open(&db_path(app)?)
}

#[tauri::command]
pub fn list_conversation_turns(
    store: State<'_, ConversationStore>,
) -> Result<Vec<ConversationTurnRecord>, String> {
    store.list()
}

#[tauri::command]
pub fn save_conversation_turn(
    store: State<'_, ConversationStore>,
    turn: ConversationTurnRecord,
) -> Result<(), String> {
    store.save(&turn)
}

#[tauri::command]
pub fn clear_conversation_turns(
    store: State<'_, ConversationStore>,
) -> Result<(), String> {
    store.clear()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn persists_and_lists_turns_locally() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("askoract-turns-{stamp}.db"));
        let store = ConversationStore::open(&path).expect("open store");
        store
            .save(&ConversationTurnRecord {
                id: "t1".into(),
                user_text: "What next?".into(),
                feedback: "Clarify the ask.".into(),
                model: "qwen".into(),
                mode: "wake".into(),
                created_at: 42,
            })
            .expect("save");
        let listed = store.list().expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].user_text, "What next?");
        assert_eq!(listed[0].feedback, "Clarify the ask.");
        store.clear().expect("clear");
        assert!(store.list().expect("list empty").is_empty());
        let _ = std::fs::remove_file(path);
    }
}
