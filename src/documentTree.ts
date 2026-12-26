import { parser } from '@lezer/json'
import type { SyntaxNode } from '@lezer/common'
import { propertyPath } from './jsonCompare'

export type Branch = {
  name: string
  type: string
  value: string
  path?: string
  raw?: string
  xml?: Node
  children?: Branch[]
  embedded?: boolean
  inner?: boolean
}

// Group before rendering so find and expand-all can reach items outside the initial range.
function group(children: Branch[], array = false): Branch[] {
  const size = 100
  if (children.length <= size) return children
  const ranges: Branch[] = []
  for (let start = 0; start < children.length; start += size) {
    const end = Math.min(start + size, children.length)
    if (end === start + 1) ranges.push(children[start])
    else ranges.push({
      name: array ? '[' + start + ' … ' + (end - 1) + ']' : '第 ' + (start + 1) + '–' + end + ' 项',
      type: 'Range',
      value: '',
      children: children.slice(start, end),
    })
  }
  return ranges
}

function jsonBranch(source: string, node: SyntaxNode, name: string, path: string, inner: boolean): Branch {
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
        JSON.parse(decoded)
        const embedded = jsonTree(decoded, true)
        branch.children = embedded.children
        branch.embedded = true
        branch.value = 'JSON ' + embedded.value
      } catch {
        // Leave ordinary strings such as "{description}" untouched.
      }
    }
    return branch
  }
  const children: Branch[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === 'Property') {
      const key = child.firstChild!
      const label = JSON.parse(source.slice(key.from, key.to))
      children.push(jsonBranch(source, child.lastChild!, label, path + propertyPath(label), inner))
    } else if (type === 'Array' && !['[', ']', ','].includes(child.name)) {
      const index = '[' + children.length + ']'
      children.push(jsonBranch(source, child, index, path + index, inner))
    }
  }
  const value = type === 'Object' ? '{' + children.length + '}' : '[' + children.length + ']'
  return { name, type, value, path, raw, children: group(children, type === 'Array'), inner }
}

export function jsonTree(source: string, inner = false): Branch {
  return jsonBranch(source, parser.parse(source).topNode.firstChild!, 'root', '$', inner)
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

function xmlBranch(el: Element, path: string): Branch {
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
    if (node instanceof Element) children.push(xmlBranch(node, childPath))
    else if (node.textContent?.trim())
      children.push({
        name: node.nodeName, type: 'String', value: node.textContent.trim(), path: childPath, xml: node,
      })
  }
  if (children.length === 1 && children[0].name === '#text')
    return { ...children[0], name: el.tagName, path, xml: el }
  return {
    name: el.tagName, type: 'Object', value: '{' + children.length + '}', path, xml: el,
    children: group(children),
  }
}

export function xmlTree(source: string) {
  const root = new DOMParser().parseFromString(source, 'application/xml').documentElement
  return xmlBranch(root, '/' + xpathName(root))
}
