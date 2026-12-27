import { propertyPath } from './jsonCompare'
import { jsonDocument, validateJson, xmlElements, type JsonRange } from './largeTransforms'
import { readXml } from './transforms'

export type Branch = {
  name: string
  type: string
  value: string
  path: string
  raw?: string
  rawKey?: string
  xml?: Node
  xmlIndex?: number
  children?: Branch[]
  embedded?: string
  inner?: boolean
}

function jsonBranch(source: string, node: JsonRange, name: string, path: string, inner: boolean): Branch {
  const type = node.name
  const raw = source.slice(node.from, node.to)
  if (type !== 'Object' && type !== 'Array') {
    const branch: Branch = { name, type, raw, value: raw, path, inner }
    if (type !== 'String') return branch
    const content = JSON.parse(raw) as string
    if (raw.includes('\\u')) branch.value = JSON.stringify(content)
    const decoded = content.trim()
    if ((decoded.startsWith('{') && decoded.endsWith('}')) ||
        (decoded.startsWith('[') && decoded.endsWith(']'))) {
      try {
        // A string is not an object in its containing document. Paths inside
        // the decoded document start at their own root, never a fictitious child.
        const embedded = jsonTree(decoded, true)
        branch.children = embedded.children
        branch.embedded = embedded.type
        branch.value = 'JSON ' + embedded.value
      } catch {
        // Leave ordinary strings such as "{description}" untouched.
      }
    }
    return branch
  }
  const children: Branch[] = []
  for (const { rawKey, node: child } of node.children()) {
    if (rawKey !== undefined) {
      const label = JSON.parse(rawKey)
      const field = jsonBranch(source, child, label, path + propertyPath(label), inner)
      field.rawKey = rawKey
      children.push(field)
    } else {
      const index = '[' + children.length + ']'
      children.push(jsonBranch(source, child, index, path + index, inner))
    }
  }
  const value = type === 'Object' ? '{' + children.length + '}' : '[' + children.length + ']'
  return { name, type, value, path, raw, children, inner }
}

export function jsonTree(source: string, inner = false): Branch {
  return jsonBranch(source, jsonDocument(source), 'root', '$', inner)
}

// Duplicate keys keep their relative order even when other keys move during sorting.
export function routeTo(root: Branch, target: Branch) {
  const route: { name: string; occurrence: number }[] = []
  function find(parent: Branch): boolean {
    if (parent === target) return true
    if (!parent.children) return false
    for (const child of parent.children) {
      if (!find(child)) continue
      let occurrence = 0
      for (const before of parent.children) {
        if (before === child) break
        if (before.name === child.name) occurrence++
      }
      route.push({ name: child.name, occurrence })
      return true
    }
    return false
  }
  if (!find(root)) throw new Error('节点已变化，请重新选择')
  return route.reverse()
}

// Rebind a remembered selection to the new parse, never to an old document's
// values. A plain JSONPath cannot distinguish duplicates or embedded documents.
export function branchAt(root: Branch, route: ReturnType<typeof routeTo>) {
  let node: Branch | undefined = root
  for (const step of route) {
    let n = step.occurrence
    node = node.children?.find(child => child.name === step.name && n-- === 0)
    if (!node) return
  }
  return node
}

function childAt(node: JsonRange, name: string, occurrence: number) {
  let index = 0
  for (const { rawKey, node: child } of node.children()) {
    const label = rawKey === undefined ? '[' + index++ + ']' : JSON.parse(rawKey)
    if (label === name && occurrence-- === 0) return child
  }
  throw new Error('节点已变化，请重新选择')
}

// Map a UTF-16 offset in decoded JSON back into its quoted string. Re-encode
// only the edited span so unrelated escape sequences keep their exact spelling.
function quotedOffset(raw: string, offset: number) {
  let i = 1
  while (offset-- > 0) {
    if (raw[i] === '\\') i += raw[i + 1] === 'u' ? 6 : 2
    else i++
  }
  return i
}

export function jsonEdit(original: string, root: Branch, target: Branch) {
  let source = original
  const wrappers: { parent: string; raw: string; start: number; padding: number }[] = []
  let node = jsonDocument(source)
  for (const step of routeTo(root, target)) {
    if (node.name === 'String') {
      const raw = source.slice(node.from, node.to)
      const decoded: string = JSON.parse(raw)
      wrappers.push({ parent: source, raw, start: node.from, padding: decoded.length - decoded.trimStart().length })
      source = decoded.trim()
      node = jsonDocument(source)
    }
    node = childAt(node, step.name, step.occurrence)
  }
  const value = source.slice(node.from, node.to)
  if (node.name !== target.type || (!target.children && target.raw !== value)) {
    throw new Error('节点已变化，请重新选择')
  }
  wrappers.reverse()
  return {
    value,
    replace(next: string) {
      // Validate without round-tripping through JS numbers or object properties.
      JSON.parse(next)
      // A valid replacement can exceed the nesting limit in its new context.
      // Check the entire document at each embedded level before committing.
      let { from, to } = node
      let result = source.slice(0, from) + next + source.slice(to)
      validateJson(result)
      for (const { parent, raw, start, padding } of wrappers) {
        from = start + quotedOffset(raw, padding + from)
        to = start + quotedOffset(raw, padding + to)
        next = JSON.stringify(next).slice(1, -1)
        result = parent.slice(0, from) + next + parent.slice(to)
        validateJson(result)
      }
      return result
    },
  }
}

function xpathLiteral(text: string) {
  if (!text.includes("'")) return "'" + text + "'"
  if (!text.includes('"')) return '"' + text + '"'
  return 'concat(' + text.split("'").map((part) => "'" + part + "'").join(`, "'", `) + ')'
}

function xpathName(node: Element | Attr) {
  // Include the actual namespace so the copied expression works without a prefix resolver.
  if (!node.namespaceURI) return node.nodeName
  return '*[local-name()=' + xpathLiteral(node.localName) +
    ' and namespace-uri()=' + xpathLiteral(node.namespaceURI) + ']'
}

function step(node: ChildNode) {
  if (node instanceof Element) return xpathName(node)
  if (node instanceof Comment) return 'comment()'
  if (node instanceof ProcessingInstruction) return 'processing-instruction(' + xpathLiteral(node.target) + ')'
  return 'text()'
}

function xmlBranch(el: Element, path: string, next: ReturnType<typeof xmlElements>, inherited = false): Branch {
  const { markup, mixed } = next()
  const space = el.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'space')
  const preserve = space === 'preserve' || (space !== 'default' && inherited)
  const children: Branch[] = Array.from(el.attributes, (attr) => {
    const name = attr.namespaceURI === 'http://www.w3.org/2000/xmlns/'
      ? 'namespace::*[name()=' + xpathLiteral(attr.prefix ? attr.localName : '') + ']'
      : '@' + xpathName(attr)
    return { name: '@' + attr.name, type: 'String', value: attr.value, path: path + '/' + name, xml: attr }
  })
  // XPath positions count only siblings matching the same node test. Include
  // indentation text when calculating indexes even though the UI omits it.
  const counts = new Map<string, number>()
  const positions = new Map<string, number>()
  for (const node of el.childNodes) {
    const name = step(node)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  for (const node of el.childNodes) {
    const name = step(node)
    const index = (positions.get(name) ?? 0) + 1
    positions.set(name, index)
    const childPath = path + '/' + name + (counts.get(name)! > 1 ? '[' + index + ']' : '')
    // Match the formatter's source-based classification. DOM text alone
    // cannot distinguish a literal &#10; from an indentation line.
    if (!preserve && !mixed && node.nodeType === Node.TEXT_NODE) continue
    const child = node instanceof Element ? xmlBranch(node, childPath, next, preserve) : {
      name: node.nodeName, type: 'String', value: node.textContent ?? '', path: childPath, xml: node,
    }
    if (counts.get(name)! > 1) child.xmlIndex = index
    children.push(child)
  }
  if (children.length === 1 && children[0].name === '#text')
    return { ...children[0], name: el.tagName, path, xml: el, raw: markup }
  return {
    name: el.tagName, type: 'Object', value: '{' + children.length + '}', path, xml: el,
    children, raw: markup,
  }
}

export function xmlTree(source: string) {
  const root = readXml(source).documentElement
  return xmlBranch(root, '/' + xpathName(root), xmlElements(source))
}

// Keep the tree to one visual line per row. Quotes delimit leading and
// trailing spaces, control characters are escaped only for the preview.
export function xmlPreview(value: string) {
  return !value || /^ | $|[\r\n\t]/.test(value) ? JSON.stringify(value) : value
}

export function xmlMarkup(item?: Branch) {
  const node = item?.xml
  if (!node || node instanceof Attr || node.nodeType === Node.TEXT_NODE) return
  return () => {
    // Preserve quote style, character references and empty-tag spelling.
    // On an inherited namespace, serialize a self-contained XML fragment.
    if (item.raw !== undefined) {
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (Array.from(parent.attributes).some(attr => attr.namespaceURI === 'http://www.w3.org/2000/xmlns/'))
          return new XMLSerializer().serializeToString(node)
      }
      return item.raw
    }
    return new XMLSerializer().serializeToString(node)
  }
}
