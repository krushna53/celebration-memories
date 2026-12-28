/**
 * The editor's preview frame asks for the page itself (view=inline), or its opening (view=inline-opening): playing by
 * itself, or waiting for a tap while its words are edited (wait=1). run: a new number starts the page afresh.
 */
export function editorView(search: Record<string, string | string[] | undefined>) {
  const opening = search.view === "inline-opening";
  if (!opening && search.view !== "inline") return undefined;
  const wait = opening && search.wait === "1";
  return {
    editor: opening ? "opening" as const : "page" as const,
    run: `${search.weddingTheme ?? ""}-${search.run ?? ""}`,
    autoOpen: opening && !wait,
    design: { ...(opening ? {} : { openingStyle: "none" }), ...(wait ? { openingStart: "" } : {}) } as Record<string, string>,
  };
}
