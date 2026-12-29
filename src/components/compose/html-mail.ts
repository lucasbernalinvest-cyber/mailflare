import { prepareEmailHtml } from "@/lib/email/html";
import { escapeHtml, htmlToPlainText } from "./rich-text-utils";

export const SOURCE_LIMIT = 100_000;

// Reuse the outgoing mail policy. Never insert the untrusted source into the editor or preview.
export function compileMail(source: string) {
	if (new TextEncoder().encode(source).length > SOURCE_LIMIT) return { error: "size" } as const;
	try {
		const safe = prepareEmailHtml(source, { forOutgoing: true });
		const template = document.createElement("template");
		template.innerHTML = safe.html;
		// The visual composer shares the app's document. Keep inline styles inside the message.
		for (const node of template.content.querySelectorAll<HTMLElement>("[style]")) {
			for (const key of ["position", "inset", "z-index", "transform", "translate", "scale", "rotate", "pointer-events"]) {
				node.style.removeProperty(key);
			}
		}
		for (const node of template.content.querySelectorAll("[data-mailflare-quote]")) {
			node.removeAttribute("data-mailflare-quote");
		}
		const html = template.innerHTML;
		const text = htmlToPlainText(html);
		if (!text.trim() && !template.content.querySelector("img[src]")) return { error: "empty" } as const;
		return { html, text, remote: safe.hasRemote } as const;
	} catch {
		return { error: "invalid" } as const;
	}
}

// A sandbox without allow-same-origin or allow-scripts. Network requests are off by default.
export function previewDocument(html: string, images: boolean) {
	const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:" + (images ? " https:" : "");
	return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:12px;background:white;color:#18202a;font:16px/1.5 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{pointer-events:none}</style></head><body inert>${html}</body></html>`;
}

export function starterTemplates(from: string, spanish: boolean) {
	const domain = from.split("@").at(-1) || "";
	const regularis = domain.toLowerCase() === "regularislegal.org";
	const brand = escapeHtml(regularis ? "Regularis Legal Limited" : domain);
	const initials = regularis ? "RL" : escapeHtml(domain.slice(0, 2).toUpperCase());
	const address = escapeHtml(from);
	const tr = (es: string, en: string) => spanish ? es : en;
	const items = [
		{
			title: tr("Bienvenida", "Welcome"),
			kicker: tr("Primer contacto", "Getting started"),
			heading: tr("Gracias por escribirnos", "Thank you for getting in touch"),
			body: tr("Hemos recibido tu consulta. Si quieres añadir algún detalle, puedes responder a este correo.", "We received your enquiry. If you have any details to add, you can reply to this email."),
			action: tr("Responder al equipo", "Contact the team"), color: "#19354b", accent: "#b28a52",
		},
		{
			title: tr("Reunión", "Meeting"),
			kicker: tr("Agenda", "Calendar"),
			heading: tr("¿Cuándo podemos hablar?", "When can we talk?"),
			body: tr("Envíanos dos horarios que te vengan bien e indica tu zona horaria. Te confirmaremos la cita por correo.", "Send us two times that work for you, including your time zone. We will confirm by email."),
			action: tr("Proponer horario", "Suggest a time"), color: "#17534a", accent: "#78b6a3",
		},
		{
			title: tr("Seguimiento", "Follow-up"),
			kicker: tr("Después de la reunión", "After our meeting"),
			heading: tr("Sigamos en contacto", "Let’s keep in touch"),
			body: tr("Gracias por tu tiempo. Si después de nuestra conversación te ha quedado alguna pregunta, estaremos encantados de responderla.", "Thank you for your time. If you have any questions after our conversation, we are happy to help."),
			action: tr("Hacer una pregunta", "Ask a question"), color: "#473961", accent: "#a89cc4",
		},
	];
	return items.map(({ title, kicker, heading, body, action, color, accent }) => ({
		title,
		html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:0 auto;border-collapse:collapse;font:16px/1.6 Arial,sans-serif;color:#273744">
  <tr><td style="padding:22px 24px;background:${color};border-bottom:4px solid ${accent};color:#ffffff">
    <strong style="font: bold 22px Georgia,serif;color:#ffffff">${initials}</strong>
    <span style="padding-left:12px;font-size:15px;color:#ffffff">${brand}</span>
  </td></tr>
  <tr><td style="padding:28px 24px;background:#ffffff">
    <p style="margin:0 0 12px;color:${color};font:bold 12px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase">${kicker}</p>
    <h1 style="margin:0 0 18px;font:30px/1.2 Georgia,serif;color:${color}">${heading}</h1>
    <p style="margin:0 0 22px">${body}</p>
    <a href="mailto:${address}" style="display:inline-block;background:${color};border-radius:6px;padding:12px 18px;color:#ffffff;text-decoration:none;font:bold 15px Arial,sans-serif">${action}</a>
  </td></tr>
  <tr><td style="padding:16px 24px;background:#f1f4f6;font-size:13px;color:#475966">${brand}<br>
    <a href="mailto:${address}" style="color:${color};overflow-wrap:anywhere">${address}</a>
  </td></tr>
</table>`,
	}));
}
