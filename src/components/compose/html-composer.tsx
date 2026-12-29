"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, Input, Label, Select, Textarea } from "@/design-system";
import { FileCode, Save, Smartphone } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { cn } from "@/lib/utils";
import { compileMail, previewDocument, starterTemplates } from "./html-mail";
import { escapeHtml, textToHtml } from "./rich-text-utils";
import type { ComposeTemplate } from "./template-types";

type Props = {
	body: string;
	subject: string;
	from: string;
	mailboxId?: string;
	disabled: boolean;
	onApply: (body: string, subject: string) => void;
};

export function HtmlComposer(props: Props) {
	const [open, setOpen] = useState(false);
	const { locale } = useLanguage();
	const label = locale === "es" ? "Editar HTML" : "Edit HTML";
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button type="button" size="sm" variant="ghost" title={label} aria-label={label}
					className="shrink-0 gap-1 text-accent hover:bg-accent-tint" disabled={props.disabled}>
					<FileCode className="size-4" /> HTML
				</Button>
			</DialogTrigger>
			{open && <Workspace {...props} close={() => setOpen(false)} />}
		</Dialog>
	);
}

function Workspace({ body, subject, from, mailboxId, onApply, close }: Props & { close: () => void }) {
	const { locale, t } = useLanguage();
	const es = locale === "es";
	const tr = (spanish: string, english: string) => es ? spanish : english;
	const starters = useMemo(() => starterTemplates(from, es), [from, es]);
	const [initial] = useState(() => {
		// Keep the mailbox signature out of the reusable template.
		const match = body.match(/<div data-mailflare-signature="1">[\s\S]*<\/div>$/);
		return { html: match ? body.slice(0, match.index) : body, signature: match?.[0] ?? "" };
	});
	const [source, setSource] = useState(initial.html || starters[0].html);
	const [baseline, setBaseline] = useState(source);
	const [choice, setChoice] = useState(initial.html ? "body" : "starter0");
	const [name, setName] = useState(subject || (initial.html ? "" : starters[0].title));
	const [saved, setSaved] = useState<ComposeTemplate[]>([]);
	const [loadFailed, setLoadFailed] = useState(false);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [mobile, setMobile] = useState(false);
	const [preview, setPreview] = useState(false);
	const [imageSource, setImageSource] = useState<string | null>(null);
	const [logo, setLogo] = useState("");
	const [addingLogo, setAddingLogo] = useState(false);
	const [compiledSource, setCompiledSource] = useState(source);
	const loading = useRef(false);

	useEffect(() => {
		const timer = window.setTimeout(() => setCompiledSource(source), 220);
		return () => window.clearTimeout(timer);
	}, [source]);

	useEffect(() => {
		const abort = new AbortController();
		void authFetch("/api/templates", { cache: "no-store", signal: abort.signal })
			.then(async response => {
				if (!response.ok) throw new Error();
				const data: { templates: ComposeTemplate[] } = await response.json();
				if (!abort.signal.aborted) setSaved(current => [...current, ...data.templates.filter(item => !current.some(row => row.id === item.id))]);
			}).catch(() => { if (!abort.signal.aborted) setLoadFailed(true); });
		return () => abort.abort();
	}, []);

	const result = useMemo(() => compileMail(compiledSource), [compiledSource]);
	const pending = source !== compiledSource;
	const images = imageSource === compiledSource;
	const invalid = result.error === "size" ? tr("El HTML supera los 100 kB.", "HTML exceeds 100 kB.")
		: result.error === "empty" ? tr("Añade texto o una imagen.", "Add text or an image.")
		: result.error ? tr("Revisa el código HTML.", "Check the HTML source.") : "";
	const ready = !busy && !pending && !!result.html;
	const previewTitle = tr("Vista previa", "Preview");
	const change = (html: string) => { setSource(html); setNotice(""); setError(""); };

	function select(key: string) {
		const row = saved.find(item => item.id === key);
		const starter = starters.find((_, index) => key === "starter" + index);
		const next = starter ?? (row ? { title: row.subject ?? "", html: row.htmlBody ?? textToHtml(row.textBody) } : { title: subject, html: initial.html });
		if (source !== baseline && !window.confirm(tr("¿Descartar los cambios del editor para abrir otra plantilla?", "Discard your editor changes to open another template?"))) return;
		setName(next.title);
		change(next.html);
		setBaseline(next.html);
		setChoice(key);
		setImageSource(null);
		setAddingLogo(false);
	}

	function addLogo() {
		try {
			const url = new URL(logo);
			if (url.protocol !== "https:" || url.username || url.password) throw new Error();
			change(`<div style="text-align:center;padding:16px"><img src="${escapeHtml(url.href)}" width="144" alt="${escapeHtml(from.split("@").at(-1) ?? "")}" style="width:144px;max-width:100%;height:auto"></div>\n${source}`);
			setLogo("");
			setAddingLogo(false);
		} catch {
			setError(tr("Usa una URL HTTPS válida para el logotipo.", "Enter a valid HTTPS logo URL."));
		}
	}

	async function save() {
		if (!ready || !name.trim() || !result.html || loading.current) return;
		loading.current = true;
		setBusy(true);
		setError("");
		setNotice("");
		try {
			const response = await authFetch("/api/templates", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ from, mailboxId, title: name.trim(), html: result.html, text: result.text }),
			});
			if (!response.ok) throw new Error();
			const data: { template: ComposeTemplate } = await response.json();
			setSaved(current => [data.template, ...current]);
			setChoice(data.template.id);
			setBaseline(source);
			setNotice(tr("Plantilla guardada", "Template saved"));
		} catch {
			setError(t("template.saveFailed"));
		} finally {
			loading.current = false;
			setBusy(false);
		}
	}

	function apply() {
		if (!ready || !result.html) return;
		onApply(result.html + initial.signature, subject.trim() ? subject : name.trim());
		close();
	}

	return (
		<DialogContent replaceable={false} showCloseButton={false}
			className="flex h-11/12 w-11/12 max-w-6xl flex-col overflow-hidden p-0 max-md:h-full max-md:max-h-full max-md:w-full max-md:rounded-none"
			onInteractOutside={event => event.preventDefault()}
			onEscapeKeyDown={event => { if (busy || source !== baseline) event.preventDefault(); }}
			onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
			<header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
				<div className="min-w-0">
					<DialogTitle className="flex items-center gap-2 text-base text-fg">
						<FileCode className="size-5 text-accent" />{tr("Editor HTML", "HTML editor")}
					</DialogTitle>
					<DialogDescription className="truncate text-xs text-fg-muted">{from}</DialogDescription>
				</div>
				<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => {
					if (source === baseline || window.confirm(tr("¿Salir sin aplicar los cambios?", "Discard your changes?"))) close();
				}}>{t("common.cancel")}</Button>
			</header>
			<div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
				<div className="flex w-full min-w-0 flex-col gap-1 md:w-60">
					<span className="text-xs font-medium text-fg-muted">{tr("Biblioteca", "Library")}</span>
					<Select density="compact" containerClassName="w-full min-w-0" className="h-9" disabled={busy}
						aria-label={tr("Biblioteca de plantillas", "Template library")} value={choice} onChange={event => select(event.target.value)}>
						<option value="body">{tr("Mensaje actual", "Current message")}</option>
						{starters.map((item, index) => <option key={item.title} value={"starter" + index}>{item.title}</option>)}
						{saved.map(item => <option key={item.id} value={item.id}>{tr("Guardada · ", "Saved · ")}{item.subject || t("template.untitled")}</option>)}
					</Select>
				</div>
				<Label className="flex min-w-0 flex-1 flex-col gap-1">
					<span className="text-xs font-medium text-fg-muted">{tr("Nombre de plantilla", "Template name")}</span>
					<Input value={name} onChange={event => { setName(event.target.value); setNotice(""); }} maxLength={200} disabled={busy}
						className="h-9 min-w-0 border-line shadow-none" aria-label={tr("Nombre de plantilla", "Template name")}
						placeholder={tr("Nombre de plantilla", "Template name")} />
				</Label>
				<Button size="sm" type="button" variant="outline" className="h-9 gap-1 border-line bg-surface hover:bg-surface-muted"
					disabled={!ready || !name.trim() || !!notice || !from} onClick={() => void save()}>
					<Save className="size-4" />{tr("Guardar copia", "Save copy")}
				</Button>
			</div>
			<div className="flex gap-2 px-3 pt-2 md:hidden">
				{[false, true].map(show => <Button key={String(show)} type="button" size="sm" variant={show === preview ? "secondary" : "ghost"}
					aria-pressed={show === preview} onClick={() => setPreview(show)}>{show ? previewTitle : tr("Código", "Code")}</Button>)}
			</div>
			<div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
				<section className={cn("flex min-h-0 min-w-0 flex-col border-line md:border-r", preview && "max-md:hidden")}>
					<div className="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
						<span className="text-sm font-semibold text-fg">{tr("Código HTML", "HTML source")}</span>
						<Button type="button" variant="ghost" size="sm" className="text-accent" disabled={busy}
							onClick={() => setAddingLogo(!addingLogo)}>{addingLogo ? t("common.cancel") : tr("+ Logotipo", "+ Logo")}</Button>
					</div>
					{addingLogo && <div className="flex gap-2 px-3 pb-2">
						<Input value={logo} className="h-8 min-w-0 flex-1" aria-label="URL" placeholder="https://…/logo.png" onChange={e => setLogo(e.target.value)} />
						<Button type="button" size="sm" onClick={addLogo} disabled={busy || !logo.trim()}>{tr("Insertar", "Insert")}</Button>
					</div>}
					<Textarea value={source} disabled={busy} onChange={e => change(e.target.value)} spellCheck={false} autoCorrect="off" autoCapitalize="off"
						aria-label={tr("Código HTML", "HTML source")} dir="ltr" placeholder="<p>…</p>"
						className="min-h-0 flex-1 resize-none rounded-none border-x-0 border-b-0 border-line-subtle p-4 font-mono text-sm leading-6 text-fg-body shadow-none focus-visible:ring-inset focus-visible:ring-focus" />
				</section>
				<section className={cn("flex min-h-0 min-w-0 flex-col", !preview && "max-md:hidden")}>
					<div className="flex h-12 shrink-0 items-center justify-between gap-1 px-3">
						<span className="text-sm font-semibold text-fg max-md:hidden">{previewTitle}</span>
						<div className="flex items-center gap-1">
							{result.remote && <Button type="button" variant="ghost" size="sm" aria-pressed={images} onClick={() => setImageSource(images ? null : compiledSource)}>
								{images ? tr("Ocultar imágenes", "Hide images") : tr("Cargar imágenes", "Load images")}
							</Button>}
							<Button type="button" variant={mobile ? "secondary" : "ghost"} size="sm" aria-pressed={mobile} className="gap-1" onClick={() => setMobile(!mobile)}>
								<Smartphone className="size-4" />{tr("Móvil", "Mobile")}
							</Button>
						</div>
					</div>
					<div className="flex min-h-0 flex-1 justify-center border-t border-line-subtle bg-surface-muted p-3">
						<iframe title={previewTitle} sandbox="" referrerPolicy="no-referrer" tabIndex={-1}
							className={cn("h-full w-full rounded-lg border border-line bg-surface shadow-sm transition-all", mobile && "max-w-sm")}
							srcDoc={previewDocument(result.html ?? "", images)} />
					</div>
				</section>
			</div>
			<footer className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
				<p role="status" className={cn("text-xs text-fg-muted", (error || invalid || loadFailed) && "text-danger", notice && "text-success")}>
					{error || invalid || notice || (loadFailed ? tr("No se pudo cargar la biblioteca.", "Could not load templates.")
						: tr("Se filtra el código no compatible. Aplicar sustituye el cuerpo del mensaje.", "Unsupported code is filtered. Applying replaces the message body."))}
				</p>
				<Button type="button" className="shrink-0 bg-primary px-4 text-on-fill hover:bg-primary-hover" disabled={!ready} onClick={apply}>
					{tr("Aplicar HTML", "Apply HTML")}
				</Button>
			</footer>
		</DialogContent>
	);
}
