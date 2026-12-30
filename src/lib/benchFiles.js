import { pickFile } from "./filePicker.js";
import { newNote } from "./notes.js";

export async function importFile(folder, mindMap) {
  const [file] = await pickFile(".md,.markdown,.txt,text/plain,text/markdown");
  if (!file) return;
  const rows = (await file.text()).replace(/\r\n?/g,"\n").split("\n");
  const title = /^#\s+/.test(rows[0]) ? rows.shift().slice(2).trim() : file.name.replace(/\.[^.]+$/,"");
  if (mindMap) {
    if (rows.at(-1) === "") rows.pop();
    if (rows[0] === "" && rows.length > 1 && /^[-*+] /.test(rows[1])) rows.shift();
    for (let i=0;i<rows.length;i++) rows[i] = rows[i].replace(/^([ \t]*)(?:[-*+]|\d+\.) /,"$1");
  }
  return newNote({ title, body: rows.join("\n"), folder, mindMap });
}

export function exportFile(note) {
  const body = note.mindMap && note.body
    ? note.body.split("\n").map(line => line.replace(/^([ \t]*)/,"$1- ")).join("\n")
    : note.body;
  const url = URL.createObjectURL(new Blob(["# ", note.title, "\n", body],{type:"text/markdown;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = note.title.replace(/[\\/:*?"<>|]/g,"_") + ".md";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
