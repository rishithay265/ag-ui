"use client";

import { Fragment, memo, type ReactNode } from "react";
import { CodeBlock } from "@/components/agents/code-block";
import type { AgentCodeLanguage } from "@/components/agents/agent-code";

const LANGUAGES: Record<string, AgentCodeLanguage> = {
  bash: "bash",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  diff: "diff",
  json: "json",
  tsx: "tsx",
  jsx: "tsx",
  ts: "typescript",
  typescript: "typescript",
  js: "typescript",
  javascript: "typescript",
};

type Block =
  | { kind: "code"; lang: string; code: string; open: boolean }
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "quote"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "paragraph"; text: string };

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*```(\w*)/);
    if (fence) {
      const body: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (/^\s*```\s*$/.test(lines[i])) {
          closed = true;
          i++;
          break;
        }
        body.push(lines[i]);
        i++;
      }
      blocks.push({ kind: "code", lang: fence[1].toLowerCase(), code: body.join("\n"), open: !closed });
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length <= 2 ? 2 : 3, text: heading[2] });
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: body.join(" ") });
      continue;
    }
    const bullet = /^\s*[-*]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const pattern = bullet.test(line) ? bullet : numbered;
      const items: string[] = [];
      while (i < lines.length && pattern.test(lines[i])) items.push(lines[i++].replace(pattern, ""));
      blocks.push({ kind: "list", ordered: pattern === numbered, items });
      continue;
    }
    const body: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !/^#{1,4}\s/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !bullet.test(lines[i]) &&
      !numbered.test(lines[i])
    ) {
      body.push(lines[i++]);
    }
    blocks.push({ kind: "paragraph", text: body.join("\n") });
  }
  return blocks;
}

const INLINE = /(!\[[^\]\n]*\]\((?:https:\/\/|data:image\/)[^\s)]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\s][^*\n]*\*)/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    if (!part) return null;
    const image = part.match(/^!\[([^\]]*)\]\(((?:https:\/\/|data:image\/)[^\s)]+)\)$/);
    if (image) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={index} src={image[2]} alt={image[1] || "Image from the agent"} className="my-2 max-w-full rounded-xl border border-border" />
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (link) {
      return (
        <a key={index} href={link[2]} target="_blank" rel="noreferrer noopener">
          {link[1]}
        </a>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** Renders the subset of Markdown the agent writes: code fences, headings, quotes, lists and inline marks. */
export const Markdown = memo(function Markdown({ content, streaming }: { content: string; streaming?: boolean }) {
  const blocks = parse(content);
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "code":
            return (
              <CodeBlock
                key={index}
                code={block.code}
                language={LANGUAGES[block.lang] ?? "text"}
                filename={block.lang || "text"}
                status={streaming && block.open ? "streaming" : "complete"}
                showLineNumbers={block.code.split("\n").length > 3}
                maxHeight={360}
                className="my-3"
              />
            );
          case "heading":
            return block.level === 2 ? (
              <h2 key={index} className="mt-5 mb-2 text-base font-semibold text-foreground first:mt-0">
                {inline(block.text)}
              </h2>
            ) : (
              <h3 key={index} className="mt-4 mb-1.5 text-sm font-semibold text-foreground first:mt-0">
                {inline(block.text)}
              </h3>
            );
          case "quote":
            return (
              <blockquote
                key={index}
                className="my-3 border-l-2 border-border pl-3 text-muted-foreground"
              >
                {inline(block.text)}
              </blockquote>
            );
          case "list": {
            const Tag = block.ordered ? "ol" : "ul";
            return (
              <Tag key={index}>
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{inline(item)}</li>
                ))}
              </Tag>
            );
          }
          default:
            return (
              <p key={index} className="whitespace-pre-wrap">
                {inline(block.text)}
              </p>
            );
        }
      })}
    </>
  );
});
