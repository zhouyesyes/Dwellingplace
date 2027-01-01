import { markdownOutline } from "./mapOutline.js";
import { pickFile } from "./filePicker.js";
import { newNote } from "./notes.js";

export async function importFile(folder, mindMap) {
  const [file] = await pickFile(".md,.markdown,.txt,text/plain,text/markdown");
  if (!file) return;
  const rows = (await file.text()).replace(/\r\n?/g,"\n").split("\n");
  const title = /^#\s+/.test(rows[0]) ? rows.shift().slice(2).trim() : file.name.replace(/\.[^.]+$/,"");
  if (mindMap && /\.m(?:d|arkdown)$/i.test(file.name)) {
    return newNote({ title, body: markdownOutline(rows), folder, mindMap });
  }
  if (mindMap) {
    if (rows.at(-1) === "") rows.pop();
    if (rows[0] === "" && rows.length > 1 && /^[-*+] /.test(rows[1])) rows.shift();
    for (let i=0;i<rows.length;i++) rows[i] = rows[i].replace(/^([ \t]*)(?:[-*+]|\d+\.) /,"$1");
  }
  return newNote({ title, body: rows.join("\n"), folder, mindMap });
}

export function exportFile(note, format = "md") {
  const txt = format === "txt";
  const body = note.mindMap && note.body
    ? note.body.split("\n").map(line => line.replace(/^([ \t]*)/,"$1- ")).join("\n")
    : note.body;
  // TXT 用文件名保留标题，正文不加列表符号，重新导入时不会多出一个根节点。
  const content = txt
    ? (note.mindMap ? note.body.replace(/(\*\*|~~|==|\*)(.+?)\1/g, "$2") : note.body)
    : `# ${note.title}\n${body}`;
  const type = txt ? "text/plain;charset=utf-8" : "text/markdown;charset=utf-8";
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = note.title.replace(/[\\/:*?"<>|]/g,"_") + (txt ? ".txt" : ".md");
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
