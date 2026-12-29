import assert from "node:assert/strict";
import test from "node:test";
import { loadComponent } from "./helpers/dom-component.mjs";

const { compileMail, previewDocument, starterTemplates } = await loadComponent("src/components/compose/html-mail.ts");
globalThis.DOMParser = window.DOMParser;

test("templates retain the sender, buttons, responsive layout and readable text", () => {
	const templates = starterTemplates("lucas@regularislegal.org", true);
	assert.equal(templates.length, 3);
	for (const { html } of templates) {
		const mail = compileMail(html);
		assert.match(mail.html, /mailto:lucas@regularislegal.org/);
		assert.match(mail.html, /max-width:\s*600px/);
		assert.match(mail.text, /Regularis Legal Limited/);
		assert.doesNotMatch(mail.text, /<table/);
		assert.equal(compileMail(mail.html).html, mail.html);
	}
	assert.doesNotMatch(starterTemplates("me@example.org", false)[0].html, /regularislegal/i);
});

test("source is sanitized before storage and the preview blocks remote content by default", () => {
	const result = compileMail('<script>alert(1)</script><input><p style="position:fixed">Test</p><a href="javascript:alert(1)">x</a><img src="https://example.org/logo.png" onerror="alert(1)">');
	assert.doesNotMatch(result.html, /script|onerror|<input|position:/i);
	assert.match(result.html, /https:\/\/example.org\/logo.png/);
	assert.equal(result.remote, true);
	assert.match(previewDocument(result.html, false), /default-src 'none'.+img-src data:"/);
	assert.match(previewDocument(result.html, true), /img-src data: https:/);
});

test("empty, unsupported-only and oversized content cannot replace a message", () => {
	assert.equal(compileMail("").error, "empty");
	assert.equal(compileMail("<script>bad()</script>").error, "empty");
	assert.equal(compileMail("á".repeat(50001)).error, "size");
});
