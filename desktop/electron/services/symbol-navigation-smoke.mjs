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
    "F12 did not open the compiler-resolved definition at its line.",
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
  await contents.executeJavaScript("document.querySelector('button[aria-label=\"Preview rename\"]').click()");
  await until(
    "(() => { const input = document.querySelector('.symbol-rename-field input'); if (!input) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'renamedApi'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()",
    "The F2 rename preview did not list compiler-resolved locations.",
  );
  await until(
    "(() => { const pane = document.querySelector('.symbol-navigation'); return !!pane?.textContent.includes('fromApi → renamedApi') && !pane.textContent.includes('collision.ts'); })()",
    "Rename preview did not isolate the resolved symbol.",
  );
  console.log("Compiler navigation smoke: F12 jumped to the right same-named definition, references reopened the usage, and rename preview excluded the unrelated symbol.");
}
