import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_CLOUD_MODELS,
  buildCompatRequestInit,
  isOpenAiCompatProvider,
  normalizeOpenRouterFreeModels,
} from "./free-models.mjs";

test("registers Groq, Gemini, and live OpenRouter free models without Ollama", () => {
  assert.equal(isOpenAiCompatProvider("groq"), true);
  assert.equal(isOpenAiCompatProvider("gemini"), true);
  assert.equal(isOpenAiCompatProvider("openrouter"), true);
  assert.equal(isOpenAiCompatProvider("ollama"), false);
  assert.ok(FREE_CLOUD_MODELS.some((m) => m.provider === "groq" && m.free));
  assert.ok(FREE_CLOUD_MODELS.some((m) => m.provider === "gemini" && m.free));
  assert.ok(FREE_CLOUD_MODELS.some((m) => m.provider === "openrouter" && m.id.endsWith(":free")));
});

test("normalizes live OpenRouter free catalog and skips alias entries", () => {
  const models = normalizeOpenRouterFreeModels({
    data: [
      { id: "~z-ai/glm-latest:free", name: "Z.ai: GLM Latest (free)", context_length: 1048576 },
      { id: "z-ai/glm-5.3:free", name: "Z.ai: GLM 5.3 (free)", context_length: 1048576 },
      { id: "openai/gpt-5", name: "Paid model", context_length: 200000 },
    ],
  });
  assert.equal(models.length, 1);
  assert.equal(models[0].id, "z-ai/glm-5.3:free");
  assert.equal(models[0].name, "GLM 5.3");
  assert.match(models[0].note, /1M context/);
});

test("builds authenticated OpenAI-compatible request descriptors for Groq and Gemini", () => {
  const groq = buildCompatRequestInit("groq", "gsk_test", { model: "openai/gpt-oss-120b", messages: [] });
  assert.equal(groq.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(groq.init.headers.Authorization, "Bearer gsk_test");

  const gemini = buildCompatRequestInit("gemini", "AIza_test", { model: "gemini-3.8-flash", messages: [] });
  assert.equal(gemini.url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(gemini.init.headers.Authorization, "Bearer AIza_test");

  assert.throws(() => buildCompatRequestInit("groq", "", {}), /Add your free Groq key/);
});
