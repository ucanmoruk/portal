"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { AlignCenter, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Link2, List, ListOrdered, Quote, Redo2, Table2, Trash2, Underline, Undo2, Unlink } from "lucide-react";
import { PROJE_GORSEL_LIMIT } from "@/lib/projeTypes";
import { errorMessage } from "./projeApi";
import styles from "./projeler.module.css";

const Gorsel = Node.create({
  name: "gorsel", group: "block", atom: true, draggable: true,
  addAttributes() {
    return {
      src: { default: "" },
      alt: { default: "" },
      genislik: {
        default: "100%",
        parseHTML: element => (/^\d{1,3}%$/.test(element.style.width) ? element.style.width : "100%"),
        renderHTML: attributes => ({ style: `width: ${attributes.genislik}` }),
      },
    };
  },
  parseHTML() { return [{ tag: "img[src]" }]; },
  renderHTML({ HTMLAttributes }) { return ["img", mergeAttributes(HTMLAttributes)]; },
});

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    link: { openOnClick: false, defaultProtocol: "https", HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" } },
  }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
  Gorsel,
];

/** "ornek.com" → "https://ornek.com"; desteklenmeyen adreslerde null. */
function normalizeUrl(value: string): string | null {
  const url = value.trim();
  if (!url || /\s/.test(url)) return null;
  if (/^(https?:\/\/|mailto:|tel:)\S+$/i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(url)) return null;
  if (url.startsWith("/")) return url;
  return /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
}

function Tool({ title, active, disabled, onRun, children }: { title: string; active?: boolean; disabled?: boolean; onRun: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled} className={active ? styles.toolActive : ""}
      onMouseDown={event => event.preventDefault()} onClick={onRun}>{children}</button>
  );
}

/**
 * Bölüm içeriği. Okuma modunda da aynı düzenleyici kullanılır: kayıtlı HTML sayfaya ham olarak
 * basılmaz, yalnızca yukarıdaki şemanın tanıdığı öğeler gösterilir.
 */
export function ProjeIcerik({ html }: { html: string }) {
  const editor = useEditor({ extensions, content: html, editable: false, immediatelyRender: false, editorProps: { attributes: { class: styles.content } } }, [html]);
  return <EditorContent editor={editor} />;
}

export default function ProjeEditor({ initialHtml, disabled, onChange, uploadImage, onUploading }: {
  initialHtml: string;
  disabled: boolean;
  onChange: (html: string) => void;
  uploadImage: (file: File) => Promise<string>;
  onUploading: (busy: boolean) => void;
}) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [linkForm, setLinkForm] = useState<{ url: string; text: string; needsText: boolean } | null>(null);
  const [uploading, setUploading] = useState(0);
  const [message, setMessage] = useState("");
  // Düzenleyici olayları ilk render'da bağlanır; güncel işleyiciye ref üzerinden ulaşılır.
  const addFilesRef = useRef<(files: File[], position?: number) => void>(() => {});

  const editor = useEditor({
    extensions,
    content: initialHtml,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: `${styles.content} ${styles.contentEditing}`, role: "textbox", "aria-label": "Bölüm içeriği", "aria-multiline": "true" },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith("image/"));
        // Word/Excel kopyaları metnin yanında bir resim de taşır; orada metni tercih et.
        if (!files.length || event.clipboardData?.getData("text/plain").trim()) return false;
        addFilesRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (moved || !files.length) return false;
        event.preventDefault();
        addFilesRef.current(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  async function addFiles(files: File[], position?: number) {
    if (!editor || disabled) return;
    setMessage("");
    setUploading(n => n + 1);
    onUploading(true);
    try {
      for (const file of files) {
        if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error("PNG, JPEG, GIF veya WebP görseli seçin.");
        if (file.size > PROJE_GORSEL_LIMIT) throw new Error("Görsel en fazla 5 MB olabilir.");
        const src = await uploadImage(file);
        if (editor.isDestroyed) return;
        const content = [{ type: "gorsel", attrs: { src, alt: file.name.replace(/\.[^.]+$/, "") } }, { type: "paragraph" }];
        const at = position === undefined ? editor.state.selection.to : Math.min(position, editor.state.doc.content.size);
        editor.chain().focus().insertContentAt(at, content).run();
      }
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setUploading(n => n - 1);
      onUploading(false);
    }
  }
  useEffect(() => { addFilesRef.current = (files, position) => { void addFiles(files, position); }; });

  if (!editor) return <div className={styles.editorLoading}>Düzenleyici yükleniyor…</div>;

  function openLink() {
    if (!editor) return;
    setMessage("");
    const inLink = editor.isActive("link");
    setLinkForm({ url: inLink ? String(editor.getAttributes("link").href ?? "") : "", text: "", needsText: editor.state.selection.empty && !inLink });
  }

  function saveLink(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!editor || !linkForm) return;
    const href = normalizeUrl(linkForm.url);
    if (!href) { setMessage("Geçerli bir bağlantı adresi girin."); return; }
    if (linkForm.needsText) {
      editor.chain().focus().insertContent([
        { type: "text", text: linkForm.text.trim() || linkForm.url.trim(), marks: [{ type: "link", attrs: { href } }] },
        { type: "text", text: " " },
      ]).run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    setLinkForm(null);
    setMessage("");
  }

  const blok = editor.isActive("heading", { level: 2 }) ? "2" : editor.isActive("heading", { level: 3 }) ? "3" : editor.isActive("heading", { level: 4 }) ? "4" : "p";
  const inTable = editor.isActive("table");
  const onGorsel = editor.isActive("gorsel");

  return (
    <div className={styles.editor}>
      <div className={styles.toolbar} role="toolbar" aria-label="Metin araçları">
        <select aria-label="Metin türü" value={blok} disabled={disabled} onChange={e => {
          const level = Number(e.target.value);
          if (level) editor.chain().focus().setHeading({ level: level as 2 | 3 | 4 }).run();
          else editor.chain().focus().setParagraph().run();
        }}>
          <option value="p">Paragraf</option><option value="2">Başlık 1</option><option value="3">Başlık 2</option><option value="4">Başlık 3</option>
        </select>
        <span className={styles.separator} />
        <Tool title="Kalın" active={editor.isActive("bold")} disabled={disabled} onRun={() => editor.chain().focus().toggleBold().run()}><Bold size={15} /></Tool>
        <Tool title="İtalik" active={editor.isActive("italic")} disabled={disabled} onRun={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} /></Tool>
        <Tool title="Altı çizili" active={editor.isActive("underline")} disabled={disabled} onRun={() => editor.chain().focus().toggleUnderline().run()}><Underline size={15} /></Tool>
        <span className={styles.separator} />
        <Tool title="Madde listesi" active={editor.isActive("bulletList")} disabled={disabled} onRun={() => editor.chain().focus().toggleBulletList().run()}><List size={15} /></Tool>
        <Tool title="Numaralı liste" active={editor.isActive("orderedList")} disabled={disabled} onRun={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15} /></Tool>
        <Tool title="Alıntı" active={editor.isActive("blockquote")} disabled={disabled} onRun={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={15} /></Tool>
        <span className={styles.separator} />
        <Tool title="Sola hizala" active={editor.isActive({ textAlign: "left" })} disabled={disabled} onRun={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft size={15} /></Tool>
        <Tool title="Ortala" active={editor.isActive({ textAlign: "center" })} disabled={disabled} onRun={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter size={15} /></Tool>
        <Tool title="Sağa hizala" active={editor.isActive({ textAlign: "right" })} disabled={disabled} onRun={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight size={15} /></Tool>
        <span className={styles.separator} />
        <Tool title="Bağlantı ekle" active={editor.isActive("link")} disabled={disabled || onGorsel} onRun={openLink}><Link2 size={15} />Link</Tool>
        {editor.isActive("link") && <Tool title="Bağlantıyı kaldır" disabled={disabled} onRun={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}><Unlink size={15} /></Tool>}
        <Tool title="Görsel ekle" disabled={disabled || uploading > 0} onRun={() => imageInput.current?.click()}><ImagePlus size={15} />{uploading > 0 ? "Yükleniyor…" : "Görsel"}</Tool>
        <Tool title="Tablo ekle" disabled={disabled || inTable} onRun={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 size={15} />Tablo</Tool>
        <span className={styles.separator} />
        <Tool title="Geri al" disabled={disabled || !editor.can().undo()} onRun={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></Tool>
        <Tool title="Yinele" disabled={disabled || !editor.can().redo()} onRun={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></Tool>
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={e => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void addFiles(files);
        }} />
      </div>

      {(inTable || onGorsel) && (
        <div className={styles.toolbar} role="toolbar" aria-label={onGorsel ? "Görsel araçları" : "Tablo araçları"}>
          {onGorsel ? <>
            <span className={styles.toolbarLabel}>Görsel boyutu</span>
            {["25%", "50%", "75%", "100%"].map(genislik => (
              <Tool key={genislik} title={`Genişlik ${genislik}`} active={editor.getAttributes("gorsel").genislik === genislik} disabled={disabled} onRun={() => editor.chain().focus().updateAttributes("gorsel", { genislik }).run()}>{genislik}</Tool>
            ))}
            <Tool title="Görseli kaldır" disabled={disabled} onRun={() => editor.chain().focus().deleteSelection().run()}><Trash2 size={15} />Kaldır</Tool>
          </> : <>
            <span className={styles.toolbarLabel}>Tablo</span>
            <Tool title="Alta satır ekle" disabled={disabled} onRun={() => editor.chain().focus().addRowAfter().run()}>+ Satır</Tool>
            <Tool title="Sağa sütun ekle" disabled={disabled} onRun={() => editor.chain().focus().addColumnAfter().run()}>+ Sütun</Tool>
            <Tool title="Satırı sil" disabled={disabled} onRun={() => editor.chain().focus().deleteRow().run()}>− Satır</Tool>
            <Tool title="Sütunu sil" disabled={disabled} onRun={() => editor.chain().focus().deleteColumn().run()}>− Sütun</Tool>
            <Tool title="Tabloyu sil" disabled={disabled} onRun={() => editor.chain().focus().deleteTable().run()}><Trash2 size={15} />Tabloyu sil</Tool>
          </>}
        </div>
      )}

      {linkForm && (
        <form className={styles.linkForm} onSubmit={saveLink} onKeyDown={e => { if (e.key === "Escape") setLinkForm(null); }}>
          <input autoFocus className={styles.field} placeholder="https://ornek.com" aria-label="Bağlantı adresi" value={linkForm.url} onChange={e => setLinkForm({ ...linkForm, url: e.target.value })} />
          {linkForm.needsText && <input className={styles.field} placeholder="Görünen metin (isteğe bağlı)" aria-label="Görünen metin" value={linkForm.text} onChange={e => setLinkForm({ ...linkForm, text: e.target.value })} />}
          <button type="submit" className={styles.primaryButton}>Bağlantıyı ekle</button>
          <button type="button" className={styles.ghostButton} onClick={() => setLinkForm(null)}>Vazgeç</button>
        </form>
      )}
      {message && <div className={styles.editorMessage} role="alert">{message}</div>}
      <EditorContent editor={editor} />
    </div>
  );
}
