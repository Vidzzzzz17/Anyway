export async function smokeSymbols(contents) {
  async function until(script, message) {
    for (let i = 0; i < 35; i++) {
      if (await contents.executeJavaScript(script)) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    throw new Error(message);
  }

  await until(
    "(() => { const row = [...document.querySelectorAll('.tree-row')].find(row => row.textContent.trim() === 'usage.ts'); if (!row) return false; row.click(); return true; })()",
    "Navigation fixture did not appear in the workspace.",
  );
  await until(
    "document.querySelector('.cm-content')?.textContent.includes('fromApi();')",
    "Navigation fixture did not open.",
  );
  await contents.executeJavaScript(
    "(() => { const editor = document.querySelector('.cm-content'); editor.focus(); editor.dispatchEvent(new KeyboardEvent('keydown', { key:'F12', code:'F12', bubbles:true, cancelable:true })); })()",
  );
  await until(
    "document.querySelector('.cm-activeLine')?.textContent.includes('export function fromApi')",
    "F12 did not open the possible definition at its line.",
  );
  await contents.executeJavaScript("document.querySelector('button[aria-label=\"Search references\"]').click()");
  await until(
    "(() => { const result = [...document.querySelectorAll('.symbol-navigation-results button')].find(item => item.textContent.includes('usage.ts:1:1')); if (!result) return false; result.click(); return true; })()",
    "Reference lookup did not show the usage.",
  );
  await until(
    "document.querySelector('.cm-activeLine')?.textContent.trim() === 'fromApi();' && !document.querySelector('.symbol-navigation')",
    "Choosing the reference did not reopen and focus its line.",
  );
  console.log("Symbol navigation smoke: F12 jumped to definition; reference panel returned to usage.ts:1:1.");
}
