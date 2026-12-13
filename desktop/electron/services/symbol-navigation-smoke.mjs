import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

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
  if (process.env.ANYWAY_SMOKE_RENAME_APPLY === "1") {
    // Renaming from a shorthand import use makes an alias. Navigate back to
    // the exported declaration to exercise workspace-wide semantic rename.
    await contents.executeJavaScript("document.querySelector('button[aria-label=\"Close code navigation\"]').click()");
    await until("!!document.querySelector('.cm-content') && !document.querySelector('.symbol-navigation')",
      "Could not return to the import usage before checking workspace rename.");
    await contents.executeJavaScript(
      "(() => { const editor = document.querySelector('.cm-content'); editor.focus(); editor.dispatchEvent(new KeyboardEvent('keydown', { key:'F12', code:'F12', bubbles:true, cancelable:true })); })()",
    );
    await until("document.querySelector('.cm-activeLine')?.textContent.includes('export function fromApi')",
      "Could not reopen the actual declaration for workspace rename.");
    await contents.executeJavaScript(
      "(() => { const editor = document.querySelector('.cm-content'); editor.focus(); editor.dispatchEvent(new KeyboardEvent('keydown', { key:'F2', code:'F2', bubbles:true, cancelable:true })); })()",
    );
    await until(
      "(() => { const input = document.querySelector('.symbol-rename-field input'); if (!input) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'renamedApi'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()",
      "F2 did not open rename at the declaration.",
    );
    await until("([...document.querySelectorAll('button')].some((btn) => btn.textContent.trim() === 'Review rename' && !btn.disabled))",
      "Workspace rename review was not available.");
    const fixture = process.env.ANYWAY_SMOKE_FOLDER;
    const read = (name) => fs.readFile(path.join(fixture, name), "utf8");
    const originals = await Promise.all(["source.ts", "usage.ts", "collision.ts"].map(read));
    await contents.executeJavaScript(`
      ([...document.querySelectorAll('button')].find((btn) => btn.textContent.trim() === 'Review rename')).click()
    `);
    await until("document.querySelector('select[aria-label=\"Review affected file\"]')?.options.length === 2",
      "Rename did not open a two-file diff review.");
    await until(`(() => {
      const picker = document.querySelector('select[aria-label="Review affected file"]');
      const usage = [...picker.options].find((opt) => opt.textContent === 'usage.ts');
      if (!usage) return false;
      picker.value = usage.value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`, "The usage diff was not available.");
    await until(`document.querySelector('.diff-title')?.textContent.includes('usage.ts') &&
      document.querySelector('.diff-body')?.textContent.includes('renamedApi();')`, "Usage diff was not rendered.");
    assert.deepEqual(await Promise.all(["source.ts", "usage.ts", "collision.ts"].map(read)), originals);
    await contents.executeJavaScript(`
      ([...document.querySelectorAll('.diff-actions button')].find((btn) => btn.textContent.trim() === 'Accept all')).click()
    `);
    await until("!!document.querySelector('button.undo-chip') && !document.querySelector('.diff-view')",
      "The reviewed rename was not applied.");
    assert.deepEqual(await Promise.all(["source.ts", "usage.ts", "collision.ts"].map(read)), [
      originals[0].replace("fromApi", "renamedApi"),
      originals[1].replaceAll("fromApi", "renamedApi"),
      originals[2],
    ]);
    await contents.executeJavaScript("document.querySelector('button.undo-chip').click()");
    await until("!document.querySelector('button.undo-chip')", "Rename Undo did not complete.");
    assert.deepEqual(await Promise.all(["source.ts", "usage.ts", "collision.ts"].map(read)), originals);
    console.log("Installed rename smoke: no writes before review/Accept, exact two-file changes, unrelated definition unchanged, full Undo.");
  }
  console.log("Compiler navigation smoke: F12 jumped to the right same-named definition, references reopened the usage, and rename preview excluded the unrelated symbol.");
}
