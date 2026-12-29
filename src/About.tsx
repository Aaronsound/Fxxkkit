import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, Github, Mail, UserRound } from 'lucide-react'
import { author, homepage, productName, version } from '../package.json'
import brand from './brand.png?inline'
import { ids } from './catalog'
import { IconButton, Modal } from './ui'
import './about.css'

export default function About({ close, copy }: {
  close: () => void
  copy: (text: string) => Promise<boolean>
}) {
  const [copied, setCopied] = useState('')
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(''), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  function copyButton(label: string, value: string) {
    const done = copied === label
    return <IconButton label={done ? '已复制' + label : '复制' + label} icon={done ? Check : Copy}
      className={done ? 'copied' : ''} size={16}
      run={async () => setCopied(await copy(value) ? label : '')} />
  }
  return (
    <Modal title={'关于 ' + productName} className="about" close={close}>
      <div className="about-brand">
        <img width="52" height="52" src={brand} alt="" />
        <strong>{productName}</strong>
        <span>v{version}</span>
      </div>
      <p>Fxxkkit 是一款离线开发工具箱，内置 {ids.length} 个工具。<br />
        格式化 JSON 和 SQL、对比文本、记录待办，都在本机完成。</p>
      <section className="about-mark" aria-label="图标寓意">
        <strong><code>f<span className="prompt-symbol">&gt;</span></code> 工具已就绪，等待你的下一条指令。</strong>
        <p>图标中的 <code>f</code> 代表 Fxxkkit，蓝色的 <code className="prompt-symbol">&gt;</code> 取自命令行提示符，<wbr />象征输入、执行与前进。</p>
      </section>
      <dl>
        <div>
          <dt><UserRound size={16} />作者</dt>
          <dd><a href={author.url} target="_blank" rel="noopener noreferrer">
            {author.name} <span>@{author.url.split('/').pop()}</span>
          </a></dd>
        </div>
        <div>
          <dt><Mail size={16} />邮箱</dt>
          <dd>{author.email}{copyButton('邮箱', author.email)}</dd>
        </div>
        <div>
          <dt><Github size={16} />GitHub</dt>
          <dd>
            <a href={homepage} target="_blank" rel="noopener noreferrer">{homepage.replace('https://', '')}</a>
            {copyButton('项目地址', homepage)}
          </dd>
        </div>
      </dl>
      <footer>
        <a href={homepage + '/releases'} target="_blank" rel="noopener noreferrer">版本记录 <ExternalLink size={14} /></a>
        <a href={homepage + '/issues'} target="_blank" rel="noopener noreferrer">问题反馈 <ExternalLink size={14} /></a>
      </footer>
    </Modal>
  )
}
