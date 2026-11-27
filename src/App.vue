<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">A</span>
        <span>AskOrAct <span class="brand-product">Desktop</span></span>
      </div>
      <span class="environment-tag">Development</span>
    </header>

    <main class="content">
      <section class="welcome" aria-labelledby="welcome-title">
        <p class="eyebrow">Research workspace</p>
        <h1 id="welcome-title">A careful interface for AskOrAct.</h1>
        <p class="intro">
          This desktop shell will connect to the existing Python API when its
          client contract is ready. Agent policy stays in the AskOrAct runtime.
        </p>

        <div class="status-panel" role="status">
          <span class="status-indicator" aria-hidden="true"></span>
          <div>
            <h2>Backend not connected</h2>
            <p>No API requests are made by this starter shell.</p>
          </div>
        </div>
      </section>

      <footer class="safety-note">
        <strong>Development only</strong>
        <span>
          No patient data or clinical actions. Recommendations must never be
          treated as execution.
        </span>
      </footer>
    </main>
  </div>
</template>

<style>
:root {
  font-family:
    Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
    sans-serif;
  font-size: 16px;
  line-height: 24px;
  font-weight: 400;
  color: #17212b;
  background: #f5f7fa;
}

* {
  box-sizing: border-box;
}

body {
  min-width: 320px;
  min-height: 100vh;
  margin: 0;
}

.app-shell {
  min-height: 100vh;
}

.topbar {
  height: 68px;
  padding: 0 6vw;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #e1e7ed;
  background: #fff;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: inherit;
  font-weight: 700;
  text-decoration: inherit;
}

.brand-mark {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: #fff;
  background: #245c68;
}

.brand-product {
  color: #61717d;
  font-weight: 500;
}

.environment-tag {
  padding: 4px 10px;
  border: 1px solid #d5e0e5;
  border-radius: 999px;
  color: #315964;
  background: #f1f7f8;
  font-size: 0.78rem;
  font-weight: 600;
}

.content {
  width: min(100% - 48px, 920px);
  min-height: calc(100vh - 68px);
  margin: 0 auto;
  padding: clamp(64px, 12vh, 132px) 0 36px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.welcome {
  max-width: 660px;
}

.eyebrow {
  margin: 0 0 18px;
  color: #286a76;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

h1 {
  max-width: 620px;
  margin: 0;
  font-size: clamp(2.25rem, 5vw, 3.8rem);
  line-height: 1.08;
  letter-spacing: -0.045em;
}

.intro {
  max-width: 590px;
  margin: 22px 0 36px;
  color: #586976;
  font-size: 1.05rem;
  line-height: 1.7;
}

.status-panel {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px 22px;
  border: 1px solid #dce5e9;
  border-radius: 10px;
  background: #fff;
}

.status-indicator {
  width: 10px;
  height: 10px;
  flex: 0 0 auto;
  margin-top: 6px;
  border-radius: 50%;
  background: #9a6a22;
}

.status-panel h2 {
  margin: 0;
  font-size: 1rem;
}

.status-panel p {
  margin: 4px 0 0;
  color: #61717d;
  font-size: 0.92rem;
}

.safety-note {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 20px;
  border-top: 1px solid #dfe5eb;
  color: #53636e;
  font-size: 0.86rem;
}

.safety-note strong {
  color: #344852;
}

@media (max-width: 560px) {
  .topbar {
    padding: 0 24px;
  }

  .content {
    width: calc(100% - 48px);
    padding-top: 72px;
  }
}
</style>
