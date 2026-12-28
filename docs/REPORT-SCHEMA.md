# Report and data export formats

Everything here is a local file. Nothing is sent over the network by the app.
Transfer to another machine is a deliberate act: save to a chosen folder or
drive and carry or copy it.

## Who gets what

| Reader | Default | Where |
|---|---|---|
| Patient | Visit slip: number, name with initial, date and time, QR code and barcode | Kiosk, **Print my slip** |
| Staff | Session report as PDF: full transcript with a time on every turn, the recommendation, session id, page numbers | Sessions, **Save report (PDF)** or **Print** |
| Another system, or research | Data export as JSON (and CSV) | Sessions, **More formats** or **Data export** |

## Session report (PDF, print, web page)

A4, one image per page drawn with the computer's own fonts, so Chinese and
English both print correctly. Text in the PDF cannot be selected or searched.
Each turn stays on one page unless it is longer than a page.

Header: clinic name, report title and date. Body: title, start and end time,
number of turns, models, session id, "Reviewed by" (always "Not yet reviewed"
in this version), the research notice, then every turn with its time, what was
said, and what AskOrAct recommended with the model name. Footer: software
version, the research notice, "Page N of M".

Not in the report yet: the agent's reasons and its sources (the reply text is
all the app holds today), a logo, and a patient reference.

## Data export: `askoract.session-export.v1`

```json
{
  "schema": "askoract.session-export.v1",
  "exported_at": "2026-12-28T10:00:00.000Z",
  "software_version": "0.1.12",
  "range": { "from": null, "to": null },
  "session_count": 1,
  "recommend_not_execute": true,
  "clinical_readiness": false,
  "sessions": [
    {
      "schema": "askoract.session-report.v1",
      "session_id": "turn-12",
      "title": "First words of the session",
      "started_at": "2026-12-28T01:00:00.000Z",
      "ended_at": "2026-12-28T01:08:00.000Z",
      "turn_count": 2,
      "models": ["qwen3-8b"],
      "software_version": "0.1.12",
      "reviewed_by": null,
      "recommend_not_execute": true,
      "clinical_readiness": false,
      "notice": "Recommend-only research prototype. ...",
      "turns": [
        {
          "index": 1,
          "at": "2026-12-28T01:00:00.000Z",
          "mode": "wake",
          "said": "...",
          "recommended": "...",
          "model": "qwen3-8b"
        }
      ]
    }
  ],
  "integrity": {
    "algorithm": "sha256",
    "canonical": "json-sorted-keys",
    "checksum": "64 hexadecimal characters"
  }
}
```

Rules:

- Times are UTC in ISO 8601.
- `range` holds the local dates chosen in **Data export**, or `null`.
- A change that removes or renames a field gets a new schema name (`.v2`).
  Adding an optional field does not.
- Identity details from the kiosk (names, documents) are **not** in this
  export.

### Checking the checksum

1. Remove the `integrity` object.
2. Write the rest as JSON with the keys of every object sorted, no spaces, and
   strings escaped as `JSON.stringify` does.
3. Take the SHA-256 of that text as UTF-8. It must equal `checksum`.

The checksum shows the file was not changed by accident or edited afterwards.
It is not a signature: someone who edits the file can also recompute it.

## CSV

UTF-8 with a byte-order mark, one row per turn:
`session_id, session_started_at, turn, at, mode, model, said, recommended`.
Cells that start with `=`, `+`, `-` or `@` get a leading apostrophe so a
spreadsheet does not run them as formulas.

## Record of prints and exports

Each print and each saved file is recorded on the device (session, kind, time,
and the path for a saved file) and listed under the report as "Printed and
exported". The record is not uploaded.

## Later: HL7 FHIR

To offer FHIR, map a session to a `Composition` (or `DocumentReference` holding
the PDF), a visit to an `Encounter`, the kiosk answers to a
`QuestionnaireResponse`, and the patient to a `Patient` with an agreed
identifier; then validate against the profile the receiving hospital uses.
None of this is built.
