import assert from 'node:assert/strict'
import { looksLikeSql } from '../src/detectSql.ts'
import { formatSql } from '../src/sql.ts'

for (const text of [
  'select 1;', 'SELECT 1 FROM dual', 'select now()', 'SELECT*FROM orders',
  '-- 订单列表\n/* 分页 */ select o.id, o.status from orders o where o.id=:id',
  'select distinct "user name" from "sales records"',
  ';WITH items AS (select 1) select * from items',
  'with recursive q(n) as (select 1 union all select n+1 from q where n<3) select * from q',
  'INSERT INTO t(id, label) values (?, ?)', 'update t set id = 42 where k = :k',
  'delete from t where id = $1', 'create table if not exists t(id int primary key)',
  'alter table t add column amount decimal(8, 2)', 'drop table if exists t',
  'explain analyze select * from t', 'select top 3 [Order ID] from [dbo].[Sales]',
  "select '--not a comment' as label from orders", 'SELECT 编号 FROM 订单',
]) assert.ok(looksLikeSql(text), text)

for (const text of [
  '', 'select', 'select a color', 'select 2 options', 'select a value from the list',
  'update the status', 'create table of contents', '-- select * from items', '/* SELECT 1 */',
  'select,from\n1,2', 'SELECTED row 1', 'id,name\n1,select', '# SQL 示例\nselect 1',
  'https://example.test/?sql=select', '{"query":"select * from users"}', 'SELECT=active&FROM=orders',
]) assert.equal(looksLikeSql(text), false, text)

const format = (input, mode = 0, indent = '  ') => {
  const output = formatSql(input, indent, mode)
  assert.equal(formatSql(output, indent, mode), output, '重复格式化应保持布局')
  return output
}
const query = "select o.id, o.status from orders o where o.id=:orderId and o.status='Paid' order by o.id desc;"
assert.equal(format(query), [
  'SELECT', '  o.id,', '  o.status', 'FROM', '  orders o', 'WHERE',
  '  o.id = :orderId', "  AND o.status = 'Paid'", 'ORDER BY', '  o.id DESC;',
].join('\n'))
assert.match(format(query, 0, '\t'), /^SELECT\n\to.id,/)
assert.match(format(query, 0, '    '), /^SELECT\n    o.id,/)
assert.equal(format('  '), '')

const parameters = [':a', '@b', '$c', '?1', ':2', '$3', '??', '?', '{{ val }}', '${table}', '#{field}', '%(name)s', '%s']
assert.equal(format('select ' + parameters.join(', ') + ' from tbl'),
  'SELECT\n  ' + parameters.join(',\n  ') + '\nFROM\n  tbl')

const mysql = format("select /*+ MAX_EXECUTION_TIME(1000) */ `Display Name`, 'A  B''s -- literal' as label, " +
  '@@session.sql_mode from `Order` where id=#{order.id, jdbcType=BIGINT} # 说明\n and region=? limit 1;', 1)
assert.ok(mysql.includes('/*+ MAX_EXECUTION_TIME(1000) */'))
assert.ok(mysql.includes("'A  B''s -- literal'"))
assert.ok(mysql.includes('@@session.sql_mode'))
assert.ok(mysql.includes('#{order.id, jdbcType=BIGINT} # 说明\n  AND region = ?'))

const comment = '/* two lines\r\n    Keep    spaces\r\n*/'
const body = "$body$do not  touch 'where';\n-- hi$body$"
const postgres = format(comment + '\nselect ' + body +
  ", data::jsonb ?| array['a','b'] from test where a=$1::int and b ?& array['c'];", 2)
assert.ok(postgres.includes(comment) && postgres.includes(body))
assert.ok(postgres.includes('data::jsonb ?|') && postgres.includes('b ?&') && postgres.includes('$1::int'))
assert.match(format("select 'first'\n'second'", 2), /'first' *\n *'second'/)

const tsql = format("select top 3 [Order ID], N'付款' from [dbo].[Order] where id=@OrderId;\nGO\nselect @@ROWCOUNT;", 3)
assert.ok(tsql.includes("TOP 3 [Order ID],\n  N'付款'"))
assert.ok(tsql.includes('[dbo].[Order]') && tsql.includes('@OrderId;') && tsql.includes('\nGO\n'))

assert.throws(() => format("select 1\n from foo where p='SECRET"), error =>
  /第 2 行，第 19 列/.test(error.message) && !error.message.includes('SECRET'))
assert.throws(() => format('select (1'), /SQL 格式化失败/)
assert.throws(() => format('select 1 /* incomplete'), /注释未闭合/)
assert.throws(() => format('select 1', 4), /方言/)
assert.throws(() => format('select ' + 'x'.repeat(256 * 1024)), /分段格式化/)
assert.throws(() => format('select 1;'.repeat(1001)), /分段格式化/)
assert.throws(() => format('select ' + '('.repeat(129) + '1' + ')'.repeat(129)), /嵌套/)
const literal = "'/*" + '(;'.repeat(1100) + "'"
assert.ok(format('select ' + literal).includes(literal))
console.log('SQL 识别、四种方言、缩进、参数、注释、字符串与处理上限测试通过')
