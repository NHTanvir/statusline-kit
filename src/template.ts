export interface WidgetNode {
  kind: "widget";
  name: string;
  mods: Record<string, string | true>;
  col: number;
}
export interface TextNode {
  kind: "text";
  text: string;
}
export type Node = WidgetNode | TextNode;

export class TemplateError extends Error {
  constructor(
    message: string,
    public col: number,
  ) {
    super(`${message} at col ${col}`);
  }
}

/** Parse `{widget:mod=val,flag}` and literal text. `{{` and `}}` are literal braces. Columns are 1-based. */
export function parseTemplate(src: string): Node[] {
  const out: Node[] = [];
  let text = "";
  const flush = (): void => {
    if (text) out.push({ kind: "text", text });
    text = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i] as string;
    if (ch === "{" && src[i + 1] === "{") {
      text += "{";
      i++;
    } else if (ch === "}" && src[i + 1] === "}") {
      text += "}";
      i++;
    } else if (ch === "}") {
      throw new TemplateError("unexpected }", i + 1);
    } else if (ch === "{") {
      const close = src.indexOf("}", i);
      if (close === -1) throw new TemplateError("missing }", i + 1);
      flush();
      const body = src.slice(i + 1, close);
      const [name = "", rest] = [
        body.split(":")[0] as string,
        body.includes(":") ? body.slice(body.indexOf(":") + 1) : undefined,
      ];
      if (!/^[a-z][a-z0-9.]*$/.test(name)) throw new TemplateError(`bad widget name "${name}"`, i + 2);
      const mods: Record<string, string | true> = {};
      if (rest !== undefined) {
        let offset = i + 2 + name.length + 1;
        for (const part of rest.split(",")) {
          const eq = part.indexOf("=");
          const key = (eq === -1 ? part : part.slice(0, eq)).trim();
          if (!/^[a-z][a-z0-9]*$/.test(key)) throw new TemplateError(`bad modifier "${part}"`, offset);
          mods[key] = eq === -1 ? true : part.slice(eq + 1);
          offset += part.length + 1;
        }
      }
      out.push({ kind: "widget", name, mods, col: i + 1 });
      i = close;
    } else text += ch;
  }
  flush();
  return out;
}

export const widgetNames = (nodes: Node[]): Set<string> =>
  new Set(nodes.filter((n): n is WidgetNode => n.kind === "widget").map((n) => n.name));
