// Detection runs on paste, including in the renderer. Inspect only the first
// statement's shape, without loading a dialect, parsing or executing anything.
export function looksLikeSql(text: string): boolean {
  const prefix = text.slice(0, 8192).trimStart()
  if (!/^(?:--|\/\*|;?\s*(?:select|with|insert|replace|update|delete|create|alter|drop|truncate|explain|show)\b)/i.test(prefix))
    return false

  // Ignore keywords and punctuation inside quoted text and comments. Keep
  // quoted identifiers distinct from strings in the projection.
  const query = prefix
    .replace(/--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[(?:\]\]|[^\]])*\]/g,
      token => token.startsWith('--') || token.startsWith('/*') ? ' ' : token[0] === "'" ? "''" : 'ident')
    .replace(/\s+/g, ' ').trim().replace(/^;\s*/, '').replace(/^explain (?:analyze )?/i, '')
    .split(';', 1)[0].trim()

  if (/^select\b/i.test(query)) {
    const projection = query.replace(/^select\s*(?:(?:distinct|all) )?(?:top (?:\d+|\(\d+\)) )?/i, '')
    const from = /\bfrom\b\s*(?=[\p{L}_#@$(])/iu.exec(projection)
    if (from) {
      const fields = projection.slice(0, from.index).trim()
      return /[*,.()'+\-/?@:]/.test(fields) || /^\d+$/.test(fields) ||
        /^[\p{L}_][\p{L}\d_$]*(?: as [\p{L}_][\p{L}\d_$]*)?$/iu.test(fields)
    }
    // Bare words like "select a color" are ambiguous without a FROM clause.
    return /^[+-]?\d+(?:$|[.,]| as | ?[+*/=-])/i.test(projection) ||
      /^(?:''|[:@$?]|[\w.]+\s*\(|(?:null|true|false|current_date|current_timestamp)\b)/i.test(projection)
  }
  return /^with (?:recursive )?[\w$]+\s*(?:\([^)]*\)\s*)?as\s*\(/i.test(query) ||
    /^(?:insert|replace) (?:ignore )?into .+\b(?:values|select|set|with)\b/i.test(query) ||
    /^update .+\bset .+=/i.test(query) ||
    /^delete from \S+/i.test(query) ||
    /^create (?:or replace )?(?:(?:temporary|temp|unique) )?(?:table|index|view) .+(?:\(|\bas select\b)/i.test(query) ||
    /^alter table \S+ (?:add|alter|drop|modify|rename|change)\b/i.test(query) ||
    /^(?:drop (?:table|index|view)|truncate table) \S+/i.test(query) ||
    /^show (?:tables|databases|columns|create table)\b/i.test(query)
}
