import { unescapeJson, jsonKeys } from './extraActions'
import { largeJson, maxOutputLength } from './largeTransforms'
import { sortJson } from './sortJson'
import { csv } from './transforms'
import type { Action } from './quickActions'

// These modes also identify the corresponding workspace commands. Drafts store
// the recipe, never a second copy of the source or any intermediate results.
export const jsonModes = ['格式化', '压缩', '键名排序', '转义', '还原'] as const
export type JsonStep = typeof jsonModes[number] | '键名列表' | '转 CSV'

export function jsonStep(action: Action): JsonStep | undefined {
  if (action.id === 'csv' && action.mode === 1) return '转 CSV'
  if (action.id !== 'json') return
  if (!action.transform) return jsonModes[action.mode]
  switch (action.label) {
    case 'JSON 字符串转义': return '转义'
    case 'JSON 字符串还原': return '还原'
    case 'JSON 键名列表': return '键名列表'
    case 'JSON 键名排序': return '键名排序'
  }
}

export function nextJsonSteps(steps: JsonStep[] | undefined, current: JsonStep | undefined,
  next: JsonStep, failed: boolean): JsonStep[] {
  // An implicit formatting preview must not change the text the user chose
  // to escape. Explicit operations, in contrast, apply to the previous result.
  const path = steps ?? (current && current !== '格式化' ? [current] : [])
  const last = path.at(-1)
  if (last === next) return path
  if (failed) return [next]
  // The last layout choice wins. Sorting and unescaping must still run.
  const layout = (step?: JsonStep) => step === '格式化' || step === '压缩'
  const projection = last === '键名列表' || last === '转 CSV'
  return [...(projection || (layout(last) && layout(next)) ? path.slice(0, -1) : path), next]
}

export function changesJsonStructure(steps?: JsonStep[]) {
  return !!steps?.some(step => step === '还原' || step === '转义' || step === '键名列表' || step === '转 CSV')
}

export function runJsonSteps(input: string, steps: JsonStep[], indent: string) {
  let value = input
  for (const step of steps) {
    switch (step) {
      case '格式化': value = largeJson(value, indent); break
      case '压缩': value = largeJson(value, ''); break
      case '键名排序': value = sortJson(value, indent); break
      case '转义': value = JSON.stringify(value); break
      case '还原': value = unescapeJson(value); break
      case '键名列表': value = jsonKeys(value); break
      case '转 CSV': value = csv(value, false); break
      default: throw new Error('请重新选择 JSON 操作')
    }
    if (value.length > maxOutputLength) throw new Error('处理结果过大，请分段处理')
  }
  return value
}
