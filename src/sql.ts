import { formatDialect, mysql, postgresql, sql, transactsql, type DialectOptions } from 'sql-formatter'

const tooLarge = 'SQL 内容过大或语句过多，请分段格式化'
const maxLength = 256 * 1024

// Reuse the dialect lexer for limits. Parentheses, semicolons and comment
// delimiters inside strings (including PostgreSQL dollar quotes) are data.
function bounded(dialect: DialectOptions): DialectOptions {
  const rules = dialect.tokenizerOptions
  return {
    ...dialect,
    tokenizerOptions: {
      ...rules,
      // Recognize MyBatis #{...} before MySQL's # line comment below.
      lineCommentTypes: dialect === mysql ? ['--'] : rules.lineCommentTypes,
      postProcess(tokens) {
        if (tokens.length > 50000) throw new Error(tooLarge)
        let depth = 0, statements = 0
        for (const [index, token] of tokens.entries()) {
          const previous = tokens[index - 1]
          if (token.type === 'DELIMITER' && ++statements > 1000) throw new Error(tooLarge)
          if (token.type === 'OPEN_PAREN' && ++depth > 128) throw new Error('SQL 嵌套超过 128 层，请分段格式化')
          if (token.type === 'CLOSE_PAREN') depth--
          if (token.raw === '*' && previous?.raw === '/' && !token.precedingWhitespace)
            throw new Error('SQL 块注释未闭合，请检查 /* 和 */')
          if (dialect === mysql && token.type === 'CUSTOM_PARAMETER' && /^#(?!\{)/.test(token.raw))
            token.type = 'LINE_COMMENT' as typeof token.type
          // Preserve the exact contents of multiline comments, including
          // optimizer hints and executable MySQL version comments.
          if (token.type === 'BLOCK_COMMENT' && /[\r\n]/.test(token.raw))
            token.type = 'DISABLE_COMMENT' as typeof token.type
          // In PostgreSQL a newline between string literals is significant.
          if (dialect === postgresql && token.type === 'STRING' && previous?.type === 'STRING' &&
              /[\r\n]/.test(token.precedingWhitespace ?? ''))
            token.text = '\n' + token.text
        }
        return rules.postProcess?.(tokens) ?? tokens
      },
    },
  }
}

// formatDialect allows the bundler to omit all unrelated dialect definitions.
const dialects = [sql, mysql, postgresql, transactsql].map(bounded)

export function formatSql(input: string, indent: string, mode: number): string {
  if (input.length > maxLength) throw new Error('SQL 超过 ' + maxLength + ' 个字符，请分段格式化')
  if (!input.trim()) return ''
  const dialect = dialects[mode]
  if (!dialect) throw new Error('请选择支持的 SQL 方言')
  try {
    return formatDialect(input, {
      dialect,
      keywordCase: 'upper',
      useTabs: indent === '\t',
      tabWidth: indent.length || 2,
      // These are lexical tokens only. Never interpolate or bind user values.
      paramTypes: {
        named: mode === 1 ? [':'] : mode === 0 ? [':', '@', '$'] : [':', '@'],
        numbered: ['$', ':', '?'],
        positional: false,
        custom: [
          { regex: String.raw`[$#]\{[^{}\r\n]+\}|\{\{[^{}\r\n]+\}\}|%(?:\(\w+\))?[sd]\b` },
          // Keep ?? identifiers together without splitting PostgreSQL ?| and ?&.
          { regex: mode === 2 ? String.raw`\?\?` : String.raw`\?\??` },
          ...(mode === 1 ? [{ regex: String.raw`#[^\r\n]*` }] : []),
        ],
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.startsWith('SQL ')) throw error
    // Parser diagnostics include snippets of the original SQL and internal
    // grammar details. Report only the location and a useful recovery hint.
    const position = /at line (\d+) column (\d+)/.exec(message)
    const where = position ? '，第 ' + position[1] + ' 行，第 ' + position[2] + ' 列' : ''
    throw new Error('SQL 格式化失败' + where + '，请检查引号、括号或切换 SQL 方言')
  }
}
