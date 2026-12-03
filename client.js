/**
 * dsh-notebook — Client half.
 *
 * One left-sidebar entry (`sidebar.panellist`) plus the page it opens (`main`).
 * The page is the whole study workspace: materials with page identity, a
 * grounded question tab, the daily report form, generated quizzes and the
 * progress visualization. All facts come from the Host half over `/notebook/*`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-notebook',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const SOURCE = 'dsh-notebook'

    /* -------------------------------------------------------------- */
    /* Copy                                                           */
    /* -------------------------------------------------------------- */

    const TEXT = {
      zh: {
        sidebarLabel: '笔记本',
        openHint: '打开学习笔记本',
        title: '学习笔记本',
        subtitle: '只根据你上传的资料回答 · 每句话都带页码 · 每天记录进度并出小测',
        actions: {
          notebook: '笔记本',
          newNotebook: '新建笔记本',
          rename: '重命名',
          remove: '删除',
          save: '保存',
          cancel: '取消',
          send: '发送',
          sending: '回答中…',
          stop: '停止等待',
          addFiles: '添加资料',
          uploading: '正在读取资料…',
          report: '记录今天的学习',
          reporting: '记录中…',
          quiz: '出小测',
          quizzing: '出题中…',
          submitQuiz: '提交答案',
          submitting: '批改中…',
          retry: '重试',
          showPages: '看原文',
          hidePages: '收起原文',
          loadPage: '读取这一页',
          deleteMaterial: '删除资料',
          confirmDeleteMaterial: '再点一次删除',
          removeNotebook: '再点一次删除',
          exportJson: '导出数据',
        },
        tabs: { chat: '提问', materials: '资料', report: '记录', quiz: '小测', progress: '进度' },
        empty: {
          noNotebookTitle: '还没有笔记本',
          noNotebookBody: '一个笔记本就是一个学习主题，比如「检验综合」「药理学」。建一个，再把课程资料放进去。',
          noMaterialsTitle: '先放资料进来',
          noMaterialsBody: '支持 PDF、DOCX、TXT、Markdown、HTML、CSV、XLSX。我会按原始页码记住每一页，之后的问题、小测和进度都只来自这些资料。',
          chatTitle: '资料外的知识，我不会用',
          chatBody: '把你复习时想不通的点写下来。回答只来自左边这些资料，每句结论都会标出【《资料名》第 N 页】；查不到我会直接说查不到。',
          reportTitle: '今天背了什么？',
          reportBody: '写完今天学到的知识点，点「记录今天的学习」。我会顺手根据今天的内容和到期复习的知识点出几道小题。',
          quizTitle: '还没有小测',
          quizBody: '先记录今天的学习，再让我按资料出题。做错的题会把对应知识点排进明天的复习。',
          progressTitle: '进度会慢慢长出来',
          progressBody: '记录学习并做完小测后，这里会显示每个知识点的掌握度、资料里还没覆盖的页码，以及需要加强的地方。',
        },
        form: {
          pointTitle: '知识点',
          pointPlaceholder: '例如：血培养采集指征',
          material: '资料',
          pages: '页码',
          pagesPlaceholder: '例如 12 或 12-14',
          note: '备注（可选）',
          notePlaceholder: '今天背到哪、哪里还卡',
          addPoint: '再加一条',
          removePoint: '删掉',
          questionPlaceholder: '想问资料里的什么？例如：第 3 页的菌血症判断标准有哪些？',
          answerPlaceholder: '写下你的答案，再对照参考答案自评',
          chooseRight: '答对了',
          chooseWrong: '没答对',
          reference: '参考答案',
          noReference: '这次没解析到参考答案，请点「看原文」对照页码。',
          pointSource: '对应知识点',
        },
        meta: {
          pages: '页',
          points: '知识点',
          due: '待复习',
          weak: '待加强',
          solid: '已掌握',
          streak: '连续学习',
          days: '天',
          today: '今天',
          coverage: '资料覆盖',
          untouched: '还没记录到的页',
          average: '整体掌握度',
          minutes: '分钟',
          citations: '引用',
          quizScore: '本次正确',
          since: '上次学习',
          noDue: '今天没有到期的知识点',
          noWeak: '没有明显薄弱的知识点',
          noReport: '今天还没记录',
          reachedOf: '{a} / {b} 页',
          materials: '资料',
          quizHistory: '小测记录',
          minutesUnit: '分钟',
        },
        status: {
          reading: '正在读取笔记本…',
          missing: '笔记本服务没有响应',
          missingNote: '这个页面通过 /notebook 接口读取数据。请确认「学习笔记本」插件已启用，然后刷新页面。',
          failed: '出了点问题',
          saved: '已保存',
          uploadFailed: '资料读取失败',
          uploadOk: '已加入资料',
          reportOk: '已记录，顺手出了 {n} 道题',
          reportOkNoQuiz: '已记录今天的学习',
          quizOk: '已批改，掌握度已更新',
          chatFailed: '回答失败',
          copied: '已复制',
          untitled: '未命名笔记本',
          confirm: '确定要删除吗？资料和进度会一起删除。',
          agentBusy: '上一句话还没答完，请等它结束',
          noQuestion: '先写一个问题',
          noReport: '至少写一条知识点',
        },
        bands: { solid: '稳', stable: '较好', shaky: '不稳', weak: '薄弱' },
      },
      en: {
        sidebarLabel: 'Notebook',
        openHint: 'Open the study notebook',
        title: 'Study notebook',
        subtitle: 'Answers only from your materials · every claim carries a page · daily reports and quizzes',
        actions: {
          notebook: 'Notebook',
          newNotebook: 'New notebook',
          rename: 'Rename',
          remove: 'Delete',
          save: 'Save',
          cancel: 'Cancel',
          send: 'Ask',
          sending: 'Answering…',
          stop: 'Stop',
          addFiles: 'Add materials',
          uploading: 'Reading materials…',
          report: 'Record today',
          reporting: 'Recording…',
          quiz: 'Make a quiz',
          quizzing: 'Writing questions…',
          submitQuiz: 'Grade answers',
          submitting: 'Grading…',
          retry: 'Retry',
          showPages: 'Show sources',
          hidePages: 'Hide sources',
          loadPage: 'Read this page',
          deleteMaterial: 'Delete material',
          confirmDeleteMaterial: 'Click again to delete',
          removeNotebook: 'Click again to delete',
          exportJson: 'Export data',
        },
        tabs: { chat: 'Ask', materials: 'Materials', report: 'Report', quiz: 'Quiz', progress: 'Progress' },
        empty: {
          noNotebookTitle: 'No notebook yet',
          noNotebookBody: 'One notebook is one subject, such as "Clinical chemistry". Create one and put its materials inside.',
          noMaterialsTitle: 'Add your materials first',
          noMaterialsBody: 'PDF, DOCX, TXT, Markdown, HTML, CSV and XLSX are supported. Every page is kept with its original page number; questions, quizzes and progress come only from these files.',
          chatTitle: 'No knowledge from outside your materials',
          chatBody: 'Write down whatever you cannot recall. Answers come only from the materials on the left and cite 【Title, page N】; when the materials do not cover it, I say so.',
          reportTitle: 'What did you study today?',
          reportBody: 'List the points you studied, then record them. I will make a few questions from today\'s points plus what is due for review.',
          quizTitle: 'No quiz yet',
          quizBody: 'Record today\'s study first, then ask for a quiz. A missed question schedules its point for tomorrow.',
          progressTitle: 'Progress builds up here',
          progressBody: 'After reports and quizzes this tab shows how well each point is held, which pages are still untouched, and what needs work.',
        },
        form: {
          pointTitle: 'Point',
          pointPlaceholder: 'e.g. Blood culture collection indications',
          material: 'Material',
          pages: 'Pages',
          pagesPlaceholder: 'e.g. 12 or 12-14',
          note: 'Note (optional)',
          notePlaceholder: 'Where you got to, what is still shaky',
          addPoint: 'Add another',
          removePoint: 'Remove',
          questionPlaceholder: 'Ask about the materials, e.g. What are the criteria on page 3?',
          answerPlaceholder: 'Write your answer, then grade it against the reference',
          chooseRight: 'Got it right',
          chooseWrong: 'Missed it',
          reference: 'Reference answer',
          noReference: 'No reference answer was parsed this time; open the sources instead.',
          pointSource: 'Knowledge points',
        },
        meta: {
          pages: 'pages',
          points: 'points',
          due: 'due',
          weak: 'shaky',
          solid: 'solid',
          streak: 'Study streak',
          days: 'days',
          today: 'today',
          coverage: 'Coverage',
          untouched: 'pages with no report',
          average: 'Overall mastery',
          minutes: 'minutes',
          citations: 'citations',
          quizScore: 'Correct',
          since: 'Last studied',
          noDue: 'Nothing due today',
          noWeak: 'No clearly weak points',
          noReport: 'Nothing recorded today',
          reachedOf: '{a} / {b} pages',
          materials: 'Materials',
          quizHistory: 'Quiz history',
          minutesUnit: 'min',
        },
        status: {
          reading: 'Reading notebooks…',
          missing: 'The notebook service is not answering',
          missingNote: 'This page reads /notebook. Make sure the Study notebook plugin is enabled, then reload.',
          failed: 'Something went wrong',
          saved: 'Saved',
          uploadFailed: 'Could not read the material',
          uploadOk: 'Material added',
          reportOk: 'Recorded, and {n} questions are ready',
          reportOkNoQuiz: 'Today\'s study recorded',
          quizOk: 'Graded; mastery updated',
          chatFailed: 'Answer failed',
          copied: 'Copied',
          untitled: 'Untitled notebook',
          confirm: 'Delete this notebook and everything in it?',
          agentBusy: 'The previous answer is still running',
          noQuestion: 'Write a question first',
          noReport: 'Add at least one point',
        },
        bands: { solid: 'Solid', stable: 'Good', shaky: 'Shaky', weak: 'Weak' },
      },
    }

    const MAX_UPLOAD_BYTES = 80 * 1024 * 1024
    const ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.html,.htm,.csv,.xlsx'

    /* -------------------------------------------------------------- */
    /* Helpers                                                        */
    /* -------------------------------------------------------------- */

    function localeOf(ctx) {
      try {
        if (ctx && ctx.locale) {
          const snapshot = typeof ctx.locale.getSnapshot === 'function' ? ctx.locale.getSnapshot() : null
          if (snapshot && snapshot.active === 'en') return 'en'
        }
      } catch {
        /* Fall through to Chinese. */
      }
      return 'zh'
    }

    function apiUrl(path) {
      const base = typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://dsh.internal/'
      return new URL(`notebook/${path}`, base).href
    }

    async function api(path, options = {}) {
      const response = await fetch(apiUrl(path), {
        method: options.method || 'GET',
        headers: { [options.binary ? 'x-dsh-notebook-upload' : 'content-type']: options.binary ? '1' : 'application/json', 'x-dsh-notebook': '1' },
        credentials: 'same-origin',
        body: options.body === undefined ? undefined : typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
        signal: options.signal,
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (response.status === 403 || response.status === 404 && !payload) {
        const error = new Error('notebook service unavailable')
        error.code = 'missing'
        throw error
      }
      if (!payload || payload.ok !== true) {
        const error = new Error(payload && payload.error && payload.error.message ? payload.error.message : `HTTP ${response.status}`)
        error.code = payload && payload.error ? payload.error.code : `http-${response.status}`
        throw error
      }
      return payload.value
    }

    function pad(value) {
      return String(value).padStart(2, '0')
    }

    function timeText(at) {
      if (!at) return '—'
      const date = new Date(at)
      if (Number.isNaN(date.getTime())) return '—'
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function dayText(day) {
      if (!day) return '—'
      const today = new Date()
      const key = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
      if (day === key) return '今天'
      return day.slice(5)
    }

    function pageList(pages) {
      if (!pages || pages.length === 0) return '—'
      const sorted = [...pages].sort((left, right) => left - right)
      const groups = []
      let start = sorted[0]
      let previous = sorted[0]
      for (const page of sorted.slice(1)) {
        if (page === previous + 1) {
          previous = page
          continue
        }
        groups.push(start === previous ? String(start) : `${start}-${previous}`)
        start = page
        previous = page
      }
      groups.push(start === previous ? String(start) : `${start}-${previous}`)
      return groups.join('、')
    }

    function bandOf(strength) {
      if (strength >= 0.85) return 'solid'
      if (strength >= 0.55) return 'stable'
      if (strength >= 0.3) return 'shaky'
      return 'weak'
    }

    function percent(value) {
      return `${Math.round((Number(value) || 0) * 100)}%`
    }

    function fileNameOf(file) {
      return file && file.name ? file.name : 'materials'
    }

    /** Copy a page citation chip: format asked of the model everywhere. */
    function citationLabel(citation) {
      return `《${citation.materialName}》第 ${citation.page} 页`
    }

    /* -------------------------------------------------------------- */
    /* Styles                                                         */
    /* -------------------------------------------------------------- */

    const CSS = `
.nb-root{flex:1;height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);
  color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;font-family:inherit;container-type:inline-size;}
.nb-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--dsw-alias-border-l1);}
.nb-head-mark{width:30px;height:30px;border-radius:9px;background:linear-gradient(140deg,#3d5afe,#7c4dff);
  display:grid;place-items:center;color:#fff;flex:0 0 auto;}
.nb-head-main{min-width:0;flex:1;}
.nb-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.nb-title{margin:0;font-size:16px;font-weight:600;letter-spacing:.01em;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.nb-picker-select{flex:0 0 auto;max-width:210px;}
.nb-picker-select .nb-select-btn{height:26px;border-radius:7px;font-size:11.5px;padding:0 7px;}
.nb-select-compact{flex:0 0 auto;max-width:260px;}
.nb-select-compact .nb-select-btn{height:26px;font-size:11.5px;}
.nb-sub{margin:3px 0 0;font-size:11.5px;color:var(--dsw-alias-label-secondary);}
.nb-head-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.nb-btn{height:28px;padding:0 11px;border-radius:8px;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}
.nb-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);}
.nb-btn:disabled{opacity:.5;cursor:not-allowed;}
.nb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.nb-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-inverted,#fff);}
.nb-btn.ghost{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary);}
.nb-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}
.nb-btn.danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent);}
.nb-btn.tiny{height:24px;padding:0 8px;font-size:11.5px;border-radius:7px;}
.nb-tabs{display:flex;gap:2px;padding:0 20px;border-bottom:1px solid var(--dsw-alias-border-l1);overflow-x:auto;}
.nb-tab{height:36px;padding:0 12px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);
  font:inherit;font-size:12.5px;cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap;}
.nb-tab:hover{color:var(--dsw-alias-label-primary);}
.nb-tab.active{color:var(--dsw-alias-brand-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600;}
.nb-tab-count{margin-left:5px;font-size:10.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}
.nb-body{flex:1;min-height:0;display:flex;}
.nb-main{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;}
.nb-side{width:280px;flex:0 0 auto;border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
  display:flex;flex-direction:column;min-height:0;}
@container (max-width:880px){.nb-side{display:none;}}
/* With the reader open, a narrow window gives the text the rail's width. */
@container (max-width:1180px){.nb-drawer-open .nb-side{display:none;}}
.nb-side-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px 8px;font-size:11.5px;
  font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-secondary);text-transform:uppercase;}
.nb-side-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 10px 14px;
  display:flex;flex-direction:column;gap:10px;}
/* Flex children shrink by default, and the section's overflow:hidden would then
   clip its page chips while the scroller never overflows. Keep them at content
   height so the rail really scrolls. */
.nb-side-scroll > *{flex:0 0 auto;}
.nb-section{border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-base);overflow:hidden;}
.nb-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-bottom:1px solid var(--dsw-alias-border-l1);}
.nb-section-title{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.02em;}
.nb-section-body{padding:9px 11px 11px;display:flex;flex-direction:column;gap:8px;}
.nb-statline{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;}
.nb-stat-big{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.01em;}
.nb-stat-label{font-size:11px;color:var(--dsw-alias-label-secondary);}
.nb-meter{display:flex;height:7px;border-radius:999px;overflow:hidden;background:var(--dsw-alias-bg-layer-2);}
.nb-meter span{display:block;height:100%;}
.nb-meter-legend{display:flex;flex-wrap:wrap;gap:8px;font-size:10.5px;color:var(--dsw-alias-label-secondary);}
.nb-meter-legend i{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:4px;}
.nb-mini{display:flex;flex-direction:column;gap:5px;}
.nb-mini-row{display:flex;align-items:center;gap:7px;font-size:11.5px;}
.nb-mini-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);}
.nb-mini-track{width:52px;height:5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;flex:0 0 auto;}
.nb-mini-fill{height:100%;border-radius:999px;}
.nb-mini-num{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;width:30px;text-align:right;flex:0 0 auto;}
.nb-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:18px 20px 28px;}
.nb-wrap{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:14px;}
.nb-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;padding:26px 22px;text-align:left;background:var(--dsw-alias-bg-layer-1);}
.nb-empty-title{margin:0 0 6px;font-size:14px;font-weight:600;}
.nb-empty-body{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.65;max-width:60ch;}
.nb-msg{display:flex;flex-direction:column;gap:5px;max-width:100%;}
.nb-msg.user{align-items:flex-end;}
.nb-bubble{max-width:92%;border-radius:12px;padding:10px 13px;font-size:13px;line-height:1.7;white-space:pre-wrap;word-break:break-word;}
.nb-md{display:flex;flex-direction:column;gap:6px;white-space:normal;}
.nb-md p{margin:0;line-height:1.72;}
.nb-md h1,.nb-md h2,.nb-md h3,.nb-md h4{margin:2px 0 0;line-height:1.45;}
.nb-md h1{font-size:14.5px;}.nb-md h2{font-size:14px;}.nb-md h3{font-size:13.5px;}.nb-md h4{font-size:13px;}
.nb-md .nb-md-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:3px;line-height:1.68;}
.nb-md blockquote{margin:0;padding-left:10px;border-left:2px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);}
.nb-md code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;
  background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 4px;}
.nb-md pre{margin:0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);overflow:auto;white-space:pre-wrap;}
.nb-msg.user .nb-bubble{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-inverted,#fff);}
.nb-msg.assistant .nb-bubble{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);}
.nb-msg-meta{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:10.5px;color:var(--dsw-alias-label-secondary);}
.nb-cite{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:6px;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);
  font:inherit;font-size:10.5px;max-width:100%;}
.nb-cite:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);}
.nb-cite-text{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.nb-drawer{position:relative;flex:0 0 auto;display:flex;flex-direction:column;min-width:320px;
  border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);}
.nb-drawer-resize{position:absolute;left:-4px;top:0;bottom:0;width:9px;cursor:col-resize;z-index:6;
  display:flex;align-items:center;justify-content:center;}
.nb-drawer-grip{width:3px;height:36px;border-radius:2px;background:var(--dsw-alias-border-l2);
  opacity:.35;transition:opacity .15s ease, background .15s ease;}
.nb-drawer:hover .nb-drawer-grip{opacity:.8;}
.nb-drawer-resize:hover .nb-drawer-grip{opacity:1;background:var(--dsw-alias-brand-primary);height:52px;}
.nb-drawer-head{flex:0 0 auto;display:flex;flex-direction:column;gap:7px;padding:12px 18px 10px;
  border-bottom:1px solid var(--dsw-alias-border-l1);}
.nb-drawer-title{display:flex;align-items:baseline;gap:8px;min-width:0;}
.nb-drawer-name{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.nb-drawer-page{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;}
.nb-drawer-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px 22px 34px;}
.nb-drawer-text{margin:0;font-family:inherit;font-size:13.5px;line-height:1.95;letter-spacing:.01em;
  color:var(--dsw-alias-label-primary);white-space:pre-wrap;word-break:break-word;}
.nb-composer{border-top:1px solid var(--dsw-alias-border-l1);padding:12px 20px 16px;background:var(--dsw-alias-bg-base);}
.nb-composer-inner{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:8px;}
.nb-textarea{width:100%;box-sizing:border-box;min-height:76px;max-height:220px;resize:vertical;border-radius:10px;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);
  font:inherit;font-size:13px;line-height:1.6;padding:10px 12px;}
.nb-textarea:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;border-color:transparent;}
.nb-composer-row{display:flex;align-items:center;justify-content:space-between;gap:8px;}
.nb-hint{font-size:11px;color:var(--dsw-alias-label-secondary);}
.nb-form{display:flex;flex-direction:column;gap:12px;}
.nb-field{display:flex;flex-direction:column;gap:5px;}
.nb-label{font-size:11.5px;font-weight:500;color:var(--dsw-alias-label-secondary);}
.nb-input{height:32px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;padding:0 9px;}
.nb-input:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.nb-select{position:relative;min-width:0;flex:1 1 200px;}
.nb-select-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;height:32px;
  padding:0 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;text-align:left;cursor:pointer;}
.nb-select-btn:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);}
.nb-select-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.nb-select-btn:disabled{opacity:.55;cursor:default;}
.nb-select-btn-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.nb-select-btn-caret{flex:0 0 auto;font-size:10px;color:var(--dsw-alias-label-secondary);}
.nb-menu{position:absolute;z-index:50;top:calc(100% + 5px);left:0;min-width:100%;max-width:420px;max-height:300px;
  overflow:auto;padding:5px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-layer-1);box-shadow:0 10px 28px rgba(0,0,0,.22);}
.nb-menu-group{padding:7px 8px 3px;font-size:10.5px;font-weight:600;letter-spacing:.02em;
  color:var(--dsw-alias-label-secondary);}
.nb-menu-item{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:6px 8px;
  border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;
  text-align:left;cursor:pointer;}
.nb-menu-item:hover{background:var(--dsw-alias-bg-layer-2);}
.nb-menu-item.selected{color:var(--dsw-alias-brand-primary);font-weight:600;}
.nb-menu-item-check{font-size:11px;}
.nb-input.grow{flex:1;min-width:0;}
.nb-point{border:1px solid var(--dsw-alias-border-l1);border-radius:11px;padding:11px;background:var(--dsw-alias-bg-layer-1);
  display:flex;flex-direction:column;gap:8px;}
.nb-point-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dsw-alias-label-secondary);}
.nb-point-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.nb-point-row .nb-input{flex:1;min-width:120px;}
.nb-material{display:flex;align-items:flex-start;gap:10px;padding:11px;border:1px solid var(--dsw-alias-border-l1);
  border-radius:11px;background:var(--dsw-alias-bg-layer-1);}
.nb-material-mark{width:30px;height:30px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);display:grid;place-items:center;
  font-size:10px;font-weight:700;color:var(--dsw-alias-label-secondary);flex:0 0 auto;text-transform:uppercase;}
.nb-material-main{flex:1;min-width:0;}
.nb-material-name{font-size:12.5px;font-weight:500;word-break:break-word;}
.nb-material-meta{margin-top:2px;font-size:11px;color:var(--dsw-alias-label-secondary);}
.nb-material-note{margin-top:4px;font-size:11px;color:var(--dsw-alias-state-warn-primary);line-height:1.5;}
.nb-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;}
.nb-folder-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:12px 12px 13px;
  border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;min-width:0;}
.nb-folder-card:hover{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);}
.nb-folder-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.nb-folder-card-name{margin-top:7px;font-size:12.5px;font-weight:600;line-height:1.4;word-break:break-word;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.nb-folder-card-meta{font-size:10.5px;color:var(--dsw-alias-label-secondary);}
.nb-crumbs{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.nb-crumbs .nb-btn.active{color:var(--dsw-alias-label-primary);font-weight:600;}
.nb-folder-files{display:flex;flex-direction:column;gap:10px;}
.nb-side-group{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.02em;padding:2px 2px 0;}
.nb-pages{display:flex;flex-wrap:wrap;gap:4px;margin-top:7px;}
.nb-page{width:22px;height:20px;border-radius:4px;border:1px solid transparent;background:var(--dsw-alias-bg-layer-2);
  color:var(--dsw-alias-label-secondary);font:inherit;font-size:9.5px;cursor:pointer;padding:0;}
.nb-page:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);}
.nb-page.covered{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-label-primary);}
.nb-page.weak{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 16%,transparent);color:var(--dsw-alias-state-error-primary);}
.nb-quiz{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;}
.nb-quiz-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;
  border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary);}
.nb-quiz-body{padding:12px 13px;display:flex;flex-direction:column;gap:10px;}
.nb-question{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px 11px;background:var(--dsw-alias-bg-base);
  display:flex;flex-direction:column;gap:8px;}
.nb-question-text{font-size:12.5px;line-height:1.65;white-space:pre-wrap;}
.nb-question-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;
  border-radius:6px;background:var(--dsw-alias-bg-layer-2);font-size:10.5px;font-weight:600;margin-right:6px;}
.nb-choices{display:flex;gap:6px;}
.nb-choice{height:26px;padding:0 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);cursor:pointer;
  background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;}
.nb-choice:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);}
.nb-choice.on-right{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent);}
.nb-choice.on-wrong{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);}
.nb-reference{border-radius:8px;background:var(--dsw-alias-bg-layer-2);padding:8px 10px;font-size:11.5px;line-height:1.65;
  color:var(--dsw-alias-label-secondary);white-space:pre-wrap;}
.nb-progress-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;}
.nb-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 13px;}
.nb-card-title{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.02em;}
.nb-card-value{margin-top:6px;font-size:24px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums;}
.nb-card-note{margin-top:2px;font-size:11px;color:var(--dsw-alias-label-secondary);}
.nb-list{display:flex;flex-direction:column;gap:1px;}
.nb-list-row{display:flex;align-items:flex-start;gap:9px;padding:8px 10px;border-radius:8px;}
.nb-list-row:hover{background:var(--dsw-alias-bg-layer-2);}
.nb-list-main{flex:1;min-width:0;}
.nb-list-title{font-size:12.5px;font-weight:500;word-break:break-word;}
.nb-list-meta{margin-top:2px;font-size:11px;color:var(--dsw-alias-label-secondary);}
.nb-dot{width:7px;height:7px;border-radius:50%;margin-top:6px;flex:0 0 auto;}
.nb-bars{display:flex;align-items:flex-end;gap:5px;height:54px;margin-top:8px;}
.nb-bar{flex:1;min-width:6px;border-radius:3px 3px 0 0;background:var(--dsw-alias-brand-primary);opacity:.75;}
.nb-bar-label{font-size:9px;color:var(--dsw-alias-label-secondary);text-align:center;margin-top:3px;}
.nb-cta-row{display:flex;gap:8px;flex-wrap:wrap;}
.nb-flash{border-radius:9px;padding:8px 11px;font-size:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);}
.nb-flash.ok{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,transparent);}
.nb-flash.error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);color:var(--dsw-alias-state-error-primary);}
.nb-flash.warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,transparent);}
.nb-busy{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:12px;}
.nb-spin{width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);
  border-top-color:var(--dsw-alias-brand-primary);animation:nb-spin .9s linear infinite;}
@keyframes nb-spin{to{transform:rotate(360deg)}}
.nb-rowline{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.nb-spacer{flex:1;}
.nb-muted{color:var(--dsw-alias-label-secondary);}
.nb-tag{display:inline-flex;align-items:center;height:19px;padding:0 6px;border-radius:5px;font-size:10px;
  background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);}
.nb-tag.due{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary);}
.nb-tag.weak{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary);}
.nb-tag.solid{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);color:var(--dsw-alias-state-success-primary);}
@media (max-width:700px){
  .nb-head{padding:12px 14px;}
  .nb-tabs{padding:0 12px;}
  .nb-scroll{padding:14px 14px 22px;}
  .nb-composer{padding:10px 14px 14px;}
}
`

    /* -------------------------------------------------------------- */
    /* Small pieces                                                   */
    /* -------------------------------------------------------------- */

    function Icon({ size = 18 }) {
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M9 6.5h14.5A4.5 4.5 0 0 1 28 11v18.5H13A4 4 0 0 1 9 25.5z', fill: '#fff', opacity: 0.96 }),
        h('path', { d: 'M13 6.5h9V18l-4.5-2.6L13 18z', fill: '#7c4dff' }),
        h('path', { d: 'M13.5 21.5h9M13.5 25h6', stroke: '#3d5afe', 'stroke-width': 1.6, 'stroke-linecap': 'round' }),
      )
    }

    /** Split inline markdown (bold, italic, code) into React nodes. */
    function renderInline(text, prefix = 'i') {
      const nodes = []
      const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|`[^`\n]+`)/g
      let last = 0
      let match
      let index = 0
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index))
        const token = match[0]
        const key = `${prefix}-${index++}`
        if (token.startsWith('**') || token.startsWith('__')) nodes.push(h('strong', { key }, token.slice(2, -2)))
        else if (token.startsWith('`')) nodes.push(h('code', { key }, token.slice(1, -1)))
        else nodes.push(h('em', { key }, token.slice(1, -1)))
        last = match.index + token.length
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes
    }

    /** Render the light markdown the model writes: headings, lists, bold, code. */
    function renderMarkdown(text) {
      const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let paragraph = []
      let listType = null
      let listItems = []
      let codeLines = null
      const flushParagraph = () => {
        if (paragraph.length === 0) return
        blocks.push(h('p', { key: `p-${blocks.length}` }, renderInline(paragraph.join(''))))
        paragraph = []
      }
      const flushList = () => {
        if (!listType) return
        blocks.push(h(listType, { key: `l-${blocks.length}`, className: 'nb-md-list' }, listItems))
        listType = null
        listItems = []
      }
      const flushAll = () => {
        flushParagraph()
        flushList()
      }
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '')
        if (/^\s*```/.test(line)) {
          if (codeLines) {
            blocks.push(h('pre', { key: `c-${blocks.length}` }, h('code', null, codeLines.join('\n'))))
            codeLines = null
          } else {
            flushAll()
            codeLines = []
          }
          continue
        }
        if (codeLines) {
          codeLines.push(raw)
          continue
        }
        if (!line.trim()) {
          flushAll()
          continue
        }
        const heading = /^(#{1,4})\s+(.+)$/.exec(line)
        if (heading) {
          flushAll()
          blocks.push(h(`h${heading[1].length}`, { key: `h-${blocks.length}` }, renderInline(heading[2])))
          continue
        }
        const bullet = /^\s*[-*•]\s+(.+)$/.exec(line)
        if (bullet) {
          flushParagraph()
          if (listType !== 'ul') {
            flushList()
            listType = 'ul'
          }
          listItems.push(h('li', { key: `li-${blocks.length}-${listItems.length}` }, renderInline(bullet[1])))
          continue
        }
        const ordered = /^\s*(\d+)[.)、]\s+(.+)$/.exec(line)
        if (ordered) {
          flushParagraph()
          if (listType !== 'ol') {
            flushList()
            listType = 'ol'
          }
          listItems.push(h('li', { key: `li-${blocks.length}-${listItems.length}` }, renderInline(ordered[2])))
          continue
        }
        const quote = /^\s*>\s?(.*)$/.exec(line)
        if (quote) {
          flushAll()
          blocks.push(h('blockquote', { key: `q-${blocks.length}` }, renderInline(quote[1])))
          continue
        }
        flushList()
        paragraph.push(line)
      }
      if (codeLines) blocks.push(h('pre', { key: `c-${blocks.length}` }, h('code', null, codeLines.join('\n'))))
      flushAll()
      return blocks.length > 0 ? blocks : [h('p', { key: 'empty' }, '')]
    }

    function shortMaterialName(material) {
      const part = /第\s*(\d+)\s*部分/.exec(material.name)
      if (part) {
        const range = material.pageStart === material.pageEnd ? `p${material.pageStart}` : `p${material.pageStart}–${material.pageEnd}`
        return `第${part[1]}部分 · ${range}`
      }
      const base = material.name.replace(/\.[A-Za-z0-9]+$/, '')
      return base.length > 28 ? `${base.slice(0, 26)}…` : base
    }

    /**
     * Themed dropdown. Native <select> paints an OS combobox that ignores the
     * app's theme (and looks dated on Windows), so this renders its own menu.
     * Options are { value, label } items; a { group: '…' } item starts a group.
     */
    function SelectMenu({ value, onChange, options, placeholder, disabled, title, className, menuWidth }) {
      const [open, setOpen] = useState(false)
      const wrapRef = useRef(null)
      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = event => {
          if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false)
        }
        const onKeyDown = event => {
          if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('mousedown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])
      const selected = options.find(option => !option.group && option.value === value)
      return h('div', { className: `nb-select${className ? ` ${className}` : ''}`, ref: wrapRef },
        h('button', {
          type: 'button',
          className: 'nb-select-btn',
          disabled: Boolean(disabled),
          title,
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
          onClick: () => setOpen(current => !current),
          onKeyDown: event => {
            if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setOpen(true)
            }
          },
        },
        h('span', { className: 'nb-select-btn-label' }, selected ? selected.label : (placeholder || '请选择')),
        h('span', { className: 'nb-select-btn-caret' }, '▾')),
        open
          ? h('div', { className: 'nb-menu', role: 'listbox', style: menuWidth ? { minWidth: menuWidth } : undefined },
            options.map((option, index) => option.group
              ? h('div', { key: `g-${option.group}-${index}`, className: 'nb-menu-group' }, option.group)
              : h('button', {
                key: `o-${option.value}-${index}`,
                type: 'button',
                role: 'option',
                'aria-selected': option.value === value,
                className: `nb-menu-item${option.value === value ? ' selected' : ''}`,
                onClick: () => {
                  setOpen(false)
                  onChange(option.value)
                },
              },
              h('span', null, option.label),
              option.value === value ? h('span', { className: 'nb-menu-item-check' }, '✓') : null)))
          : null)
    }

    function FolderIcon({ size = 44 }) {
      return h('svg', { viewBox: '0 0 48 48', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M4.5 12.8A3.8 3.8 0 0 1 8.3 9h9.4l3.8 4.4h18.2a3.8 3.8 0 0 1 3.8 3.8v19.5a3.8 3.8 0 0 1-3.8 3.8H8.3a3.8 3.8 0 0 1-3.8-3.8z', fill: '#E8A32B' }),
        h('path', { d: 'M4.5 20.2h39v16.5a3.8 3.8 0 0 1-3.8 3.8H8.3a3.8 3.8 0 0 1-3.8-3.8z', fill: '#FFD166' }),
        h('path', { d: 'M9 24.2h30', stroke: '#D9941E', 'stroke-width': 1.3, 'stroke-linecap': 'round', opacity: 0.45 }),
      )
    }

    function Flash({ flash, onDismiss }) {
      useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(onDismiss, 4600)
        return () => clearTimeout(timer)
      }, [flash])
      if (!flash) return null
      return h('div', { className: `nb-flash ${flash.kind || ''}`, role: 'status' }, flash.text)
    }

    function Meter({ summary }) {
      const totals = summary.totalPoints || 0
      const total = Math.max(1, totals)
      const solid = summary.solid || 0
      const weak = summary.weak || 0
      const stable = Math.max(0, totals - solid - weak)
      const parts = [
        ['var(--dsw-alias-state-success-primary)', solid],
        ['var(--dsw-alias-state-warn-primary)', stable],
        ['var(--dsw-alias-state-error-primary)', weak],
      ]
      return h('div', { className: 'nb-meter', role: 'img', 'aria-label': `已掌握 ${solid} 个，共 ${totals} 个知识点` },
        parts.map(([color, value], index) => h('span', {
          key: index,
          style: { width: `${(Math.max(0, value) / total) * 100}%`, background: color, opacity: index === 0 ? 0.95 : 0.8 },
        })),
      )
    }

    function MiniRow({ label, value, color }) {
      return h('div', { className: 'nb-mini-row' },
        h('span', { className: 'nb-mini-name', title: label }, label),
        h('span', { className: 'nb-mini-track' }, h('span', { className: 'nb-mini-fill', style: { width: `${Math.round((Number(value) || 0) * 100)}%`, background: color } })),
        h('span', { className: 'nb-mini-num' }, percent(value)),
      )
    }

    /* -------------------------------------------------------------- */
    /* Materials tab                                                  */
    /* -------------------------------------------------------------- */

    function MaterialView({ material, onDelete, onOpenPage, busy, folders, onMove }) {
      const t = TEXT[currentLocale()] || TEXT.zh
      const [confirm, setConfirm] = useState(false)
      useEffect(() => {
        if (!confirm) return undefined
        const timer = setTimeout(() => setConfirm(false), 4000)
        return () => clearTimeout(timer)
      }, [confirm])
      const range = material.pageStart === material.pageEnd
        ? `p${material.pageStart}`
        : `p${material.pageStart}–p${material.pageEnd}`
      return h('div', { className: 'nb-material' },
        h('div', { className: 'nb-material-mark' }, (material.name.split('.').pop() || '').slice(0, 4)),
        h('div', { className: 'nb-material-main' },
          h('div', { className: 'nb-material-name' }, material.name),
          h('div', { className: 'nb-material-meta' },
            `${material.pageCount} 页 · 页码 ${range} · ${timeText(material.addedAt)}`),
          material.notes && material.notes.length > 0
            ? material.notes.map((note, index) => h('div', { key: index, className: 'nb-material-note' }, note))
            : null,
          h('div', { className: 'nb-pages' },
            (material.pages || []).slice(0, 60).map(page => h('button', {
              key: page.number,
              type: 'button',
              className: `nb-page${page.chars === 0 ? ' nb-empty-page' : ''}`,
              title: `第 ${page.number} 页 · ${page.chars} 字${page.title ? ` · ${page.title}` : ''}`,
              onClick: () => onOpenPage(material, page.number),
            }, page.number))),
          (material.pages || []).length > 60 ? h('div', { className: 'nb-muted', style: { fontSize: '10.5px', marginTop: '4px' } }, `…共 ${material.pages.length} 页`) : null,
          onMove
            ? h('div', { className: 'nb-rowline', style: { marginTop: '8px' } },
              h('span', { className: 'nb-hint' }, '所在文件夹'),
              h(SelectMenu, {
                value: material.folder || '',
                options: (folders || []).map(folder => ({ value: folder, label: folder })),
                disabled: Boolean(busy),
                title: '把这份资料换到别的文件夹',
                className: 'nb-select-compact',
                onChange: folder => onMove(material, { folder }),
              }))
            : null,
        ),
        h('button', {
          type: 'button',
          className: 'nb-btn tiny danger',
          disabled: Boolean(busy),
          onClick: () => {
            if (!confirm) {
              setConfirm(true)
              return
            }
            setConfirm(false)
            onDelete(material)
          },
        }, confirm ? '确认删除资料与进度' : '删除'),
      )
    }

    /* -------------------------------------------------------------- */
    /* Chat tab                                                       */
    /* -------------------------------------------------------------- */

    function SourceChip({ citation, onClick }) {
      return h('button', {
        type: 'button',
        className: 'nb-cite',
        title: `${citationLabel(citation)} · 点击看原文`,
        onClick: () => onClick(citation),
      }, h('span', { className: 'nb-cite-text' }, citationLabel(citation)))
    }

    function MessageRow({ message, onOpenCitation }) {
      const isUser = message.role === 'user'
      return h('div', { className: `nb-msg ${isUser ? 'user' : 'assistant'}` },
        h('div', { className: `nb-bubble${isUser ? '' : ' nb-md'}` },
          isUser ? message.text : renderMarkdown(message.text)),
        h('div', { className: 'nb-msg-meta' },
          h('span', null, timeText(message.at)),
          !isUser && message.citations && message.citations.length > 0
            ? message.citations.slice(0, 8).map((citation, index) => h(SourceChip, {
              key: `${citation.materialId}-${citation.page}-${index}`,
              citation,
              onClick: onOpenCitation,
            }))
            : null,
          !isUser && message.citations && message.citations.length > 8
            ? h('span', { className: 'nb-muted' }, `+${message.citations.length - 8}`)
            : null,
        ),
      )
    }

    function ChatTab({ notebook, onAsk, busy, onOpenCitation, onGoMaterials }) {
      const t = useCopy()
      const [draft, setDraft] = useState('')
      const scrollRef = useRef(null)
      const messages = notebook.messages || []
      useEffect(() => {
        const node = scrollRef.current
        if (node) node.scrollTop = node.scrollHeight
      }, [messages.length, busy])
      const submit = () => {
        const value = draft.trim()
        if (!value || busy) return
        setDraft('')
        void onAsk(value)
      }
      if (!notebook.materials || notebook.materials.length === 0) {
        return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
          h('div', { className: 'nb-empty' },
            h('h3', { className: 'nb-empty-title' }, t.empty.noMaterialsTitle),
            h('p', { className: 'nb-empty-body' }, t.empty.noMaterialsBody),
            h('div', { className: 'nb-cta-row', style: { marginTop: '14px' } },
              h('button', { type: 'button', className: 'nb-btn primary', onClick: onGoMaterials }, t.actions.addFiles))),
        ))
      }
      return h(React.Fragment, null,
        h('div', { className: 'nb-scroll', ref: scrollRef },
          h('div', { className: 'nb-wrap' },
            messages.length === 0
              ? h('div', { className: 'nb-empty' },
                h('h3', { className: 'nb-empty-title' }, t.empty.chatTitle),
                h('p', { className: 'nb-empty-body' }, t.empty.chatBody))
              : messages.map(message => h(MessageRow, { key: message.id, message, onOpenCitation })),
            busy
              ? h('div', { className: 'nb-busy' }, h('span', { className: 'nb-spin' }), t.actions.sending, h('span', { className: 'nb-muted' }, '资料检索 → 逐页核对 → 标注页码'))
              : null,
          ),
        ),
        h('div', { className: 'nb-composer' },
          h('div', { className: 'nb-composer-inner' },
            h('textarea', {
              className: 'nb-textarea',
              value: draft,
              placeholder: t.form.questionPlaceholder,
              onChange: event => setDraft(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit()
              },
            }),
            h('div', { className: 'nb-composer-row' },
              h('span', { className: 'nb-hint' }, 'Ctrl / ⌘ + Enter 发送 · 回答只来自这份资料，并标出页码'),
              h('button', { type: 'button', className: 'nb-btn primary', disabled: busy || !draft.trim(), onClick: submit },
                busy ? t.actions.sending : t.actions.send),
            ),
          ),
        ),
      )
    }

    /* -------------------------------------------------------------- */
    /* Report tab                                                     */
    /* -------------------------------------------------------------- */

    function ReportTab({ notebook, onSubmit, busy, flash }) {
      const t = TEXT[currentLocale()] || TEXT.zh
      const materials = notebook.materials || []
      const defaultMaterialId = materials[0] ? materials[0].id : ''
      const [rows, setRows] = useState([{ title: '', materialId: defaultMaterialId, pages: '' }])
      const [note, setNote] = useState('')
      const [minutes, setMinutes] = useState('')
      const update = (index, patch) => setRows(current => current.map((row, position) => (position === index ? { ...row, ...patch } : row)))
      const valid = rows.some(row => row.title.trim())
      const materialsByFolder = []
      for (const material of materials) {
        const folder = material.folder || '根目录'
        const bucket = materialsByFolder.find(entry => entry.folder === folder)
        if (bucket) bucket.items.push(material)
        else materialsByFolder.push({ folder, items: [material] })
      }
      const rowMaterial = row => materials.find(material => material.id === row.materialId)
      const materialOptions = [{
        value: '',
        label: materials.length > 1 ? '选择资料' : (materials[0] ? shortMaterialName(materials[0]) : '没有资料'),
      }]
      for (const group of materialsByFolder) {
        materialOptions.push({ group: group.folder })
        for (const material of group.items) materialOptions.push({ value: material.id, label: shortMaterialName(material) })
      }
      return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
        h('div', { className: 'nb-empty', style: { padding: '16px 18px' } },
          h('h3', { className: 'nb-empty-title' }, t.empty.reportTitle),
          h('p', { className: 'nb-empty-body' }, t.empty.reportBody)),
        h('div', { className: 'nb-form' },
          rows.map((row, index) => h('div', { className: 'nb-point', key: index },
            h('div', { className: 'nb-point-head' },
              h('span', null, `${t.form.pointTitle} ${index + 1}`),
              rows.length > 1 ? h('button', { type: 'button', className: 'nb-btn tiny ghost', onClick: () => setRows(current => current.filter((_, position) => position !== index)) }, t.form.removePoint) : null),
            h('input', {
              className: 'nb-input',
              placeholder: t.form.pointPlaceholder,
              value: row.title,
              onChange: event => update(index, { title: event.target.value }),
            }),
            h('div', { className: 'nb-point-row' },
              h(SelectMenu, {
                value: row.materialId,
                options: materialOptions,
                title: '这份知识点记在哪份资料里',
                onChange: value => update(index, { materialId: value }),
              }),
              h('input', {
                className: 'nb-input',
                placeholder: rowMaterial(row)
                  ? `页码（p${rowMaterial(row).pageStart}–${rowMaterial(row).pageEnd}）`
                  : t.form.pagesPlaceholder,
                style: { maxWidth: '190px' },
                value: row.pages,
                onChange: event => update(index, { pages: event.target.value }),
              }),
            ),
          )),
          h('button', {
            type: 'button',
            className: 'nb-btn ghost',
            style: { alignSelf: 'flex-start' },
            onClick: () => setRows(current => [...current, { title: '', materialId: '', pages: '' }]),
          }, `+ ${t.form.addPoint}`),
          h('div', { className: 'nb-point-row' },
            h('div', { className: 'nb-field', style: { flex: 1 } },
              h('span', { className: 'nb-label' }, t.form.note),
              h('textarea', {
                className: 'nb-textarea',
                style: { minHeight: '58px' },
                placeholder: t.form.notePlaceholder,
                value: note,
                onChange: event => setNote(event.target.value),
              })),
            h('div', { className: 'nb-field', style: { width: '130px', flex: '0 0 auto' } },
              h('span', { className: 'nb-label' }, '学了多久（分钟）'),
              h('input', {
                className: 'nb-input',
                type: 'number',
                min: 0,
                max: 720,
                placeholder: '可选',
                value: minutes,
                onChange: event => setMinutes(event.target.value),
              }))),
          h('div', { className: 'nb-cta-row' },
            h('button', {
              type: 'button',
              className: 'nb-btn primary',
              disabled: busy || !valid,
              onClick: () => {
                const points = rows.filter(row => row.title.trim()).map(row => ({
                  title: row.title.trim(),
                  materialId: row.materialId,
                  pages: row.pages.trim(),
                }))
                void onSubmit({ points, note, minutes }).then(() => {
                  setRows([{ title: '', materialId: '', pages: '' }])
                  setNote('')
                  setMinutes('')
                }).catch(() => {})
              },
            }, busy ? t.actions.reporting : `${t.actions.report}，出小测`),
            h('button', {
              type: 'button',
              className: 'nb-btn',
              disabled: busy || !valid,
              onClick: () => {
                const points = rows.filter(row => row.title.trim()).map(row => ({
                  title: row.title.trim(),
                  materialId: row.materialId,
                  pages: row.pages.trim(),
                }))
                void onSubmit({ points, note, minutes, skipQuiz: true }).then(() => {
                  setRows([{ title: '', materialId: '', pages: '' }])
                  setNote('')
                  setMinutes('')
                }).catch(() => {})
              },
            }, t.actions.report),
          ),
        ),
      ))
    }

    /* -------------------------------------------------------------- */
    /* Quiz tab                                                       */
    /* -------------------------------------------------------------- */

    function QuizCard({ quiz, onReview, busy, onOpenCitation }) {
      const t = useCopy()
      const [answers, setAnswers] = useState({})
      const [choices, setChoices] = useState({})
      const [revealed, setRevealed] = useState({})
      const results = quiz.results || {}
      const done = quiz.status === 'done'
      const setAnswer = (id, value) => setAnswers(current => ({ ...current, [id]: value }))
      const setChoice = (id, value) => setChoices(current => ({ ...current, [id]: value }))
      const pending = quiz.questions.filter(question => !results[question.id] && choices[question.id] !== undefined)
      return h('div', { className: 'nb-quiz' },
        h('div', { className: 'nb-quiz-head' },
          h('span', null, `${dayText(quiz.day)} · ${quiz.questions.length} 道`),
          h('span', { className: 'nb-rowline' },
            done ? h('span', { className: 'nb-tag solid' }, `${t.meta.quizScore} ${quiz.correct}/${quiz.total}`) : null,
            quiz.status === 'partial' ? h('span', { className: 'nb-tag due' }, `已批 ${Object.keys(results).length}/${quiz.questions.length}`) : null,
          )),
        h('div', { className: 'nb-quiz-body' },
          quiz.questions.map(question => h('div', { className: 'nb-question', key: question.id },
            h('div', { className: 'nb-question-text' },
              h('span', { className: 'nb-question-badge' }, question.number),
              h('span', null, renderInline(question.text, `q-${question.id}`)),
              question.citation
                ? h('div', { style: { marginTop: '6px' } }, h(SourceChip, { citation: question.citation, onClick: onOpenCitation }))
                : null),
            h('input', {
              className: 'nb-input',
              placeholder: t.form.answerPlaceholder,
              value: answers[question.id] === undefined ? (results[question.id] ? results[question.id].answer : '') : answers[question.id],
              onChange: event => setAnswer(question.id, event.target.value),
              disabled: Boolean(results[question.id]),
            }),
            h('div', { className: 'nb-rowline' },
              h('button', {
                type: 'button',
                className: `nb-choice${choices[question.id] === true || (results[question.id] && results[question.id].correct) ? ' on-right' : ''}`,
                onClick: () => setChoice(question.id, true),
                disabled: Boolean(results[question.id]),
              }, t.form.chooseRight),
              h('button', {
                type: 'button',
                className: `nb-choice${choices[question.id] === false || (results[question.id] && results[question.id].correct === false) ? ' on-wrong' : ''}`,
                onClick: () => setChoice(question.id, false),
                disabled: Boolean(results[question.id]),
              }, t.form.chooseWrong),
              question.answer
                ? h('button', {
                  type: 'button',
                  className: 'nb-btn tiny ghost',
                  onClick: () => setRevealed(current => ({ ...current, [question.id]: !current[question.id] })),
                }, revealed[question.id] || results[question.id] ? '收起答案' : '看参考答案')
                : null,
              results[question.id]
                ? h('span', { className: 'nb-muted', style: { fontSize: '10.5px' } }, timeText(results[question.id].at))
                : null,
            ),
            question.answer && (revealed[question.id] || results[question.id])
              ? h('div', { className: 'nb-reference nb-md' }, renderMarkdown(question.answer))
              : null,
          )),
          done || pending.length === 0 ? null : h('button', {
            type: 'button',
            className: 'nb-btn primary',
            disabled: busy,
            onClick: () => {
              const payload = pending.map(question => ({
                id: question.id,
                correct: choices[question.id] === true,
                answer: answers[question.id] || '',
              }))
              void onReview(quiz, payload)
            },
          }, busy ? t.actions.submitting : `${t.actions.submitQuiz}（${pending.length} 题）`),
        ),
      )
    }

    function QuizTab({ notebook, onReview, busy, onOpenCitation, onMakeQuiz, makingQuiz }) {
      const t = useCopy()
      const quizzes = [...(notebook.quizzes || [])].reverse()
      if (quizzes.length === 0) {
        return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
          h('div', { className: 'nb-empty' },
            h('h3', { className: 'nb-empty-title' }, t.empty.quizTitle),
            h('p', { className: 'nb-empty-body' }, t.empty.quizBody)),
          h('div', { className: 'nb-cta-row' },
            h('button', { type: 'button', className: 'nb-btn primary', disabled: makingQuiz, onClick: onMakeQuiz },
              makingQuiz ? t.actions.quizzing : t.actions.quiz)),
        ))
      }
      return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
        h('div', { className: 'nb-rowline' },
          h('span', { className: 'nb-muted', style: { fontSize: '11.5px' } }, `${quizzes.length} 次小测`),
          h('span', { className: 'nb-spacer' }),
          h('button', { type: 'button', className: 'nb-btn primary tiny', disabled: makingQuiz, onClick: onMakeQuiz },
            makingQuiz ? t.actions.quizzing : t.actions.quiz)),
        quizzes.map(quiz => h(QuizCard, {
          key: quiz.id,
          quiz,
          onReview,
          busy,
          onOpenCitation,
        })),
      ))
    }

    /* -------------------------------------------------------------- */
    /* Progress tab                                                   */
    /* -------------------------------------------------------------- */

    function ProgressTab({ notebook, dashboard, loading, onOpenCitation, onMakeQuiz, makingQuiz }) {
      const t = useCopy()
      const summary = dashboard && dashboard.summary ? dashboard.summary : null
      const coverageList = dashboard && dashboard.coverage ? dashboard.coverage : []
      const plan = dashboard && dashboard.plan ? dashboard.plan : null
      const recent = summary ? summary.recent : []
      // Study time is optional, so the bars fall back to knowledge-point counts
      // when nobody has reported minutes yet.
      const usesMinutes = recent.some(day => (day.minutes || 0) > 0)
      const barValue = day => (usesMinutes ? day.minutes || 0 : day.points || 0)
      const maxBar = Math.max(1, ...recent.map(barValue))
      if (!summary) {
        return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
          loading
            ? h('div', { className: 'nb-busy' }, h('span', { className: 'nb-spin' }), '正在计算进度…')
            : h('div', { className: 'nb-empty' },
              h('h3', { className: 'nb-empty-title' }, t.empty.progressTitle),
              h('p', { className: 'nb-empty-body' }, t.empty.progressBody))))
      }
      const bands = [
        ['solid', summary.solid, 'var(--dsw-alias-state-success-primary)'],
        ['stable', Math.max(0, summary.totalPoints - summary.solid - summary.weak), 'var(--dsw-alias-state-warn-primary)'],
        ['weak', summary.weak, 'var(--dsw-alias-state-error-primary)'],
      ]
      return h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
        h('div', { className: 'nb-progress-grid' },
          h('div', { className: 'nb-card' },
            h('div', { className: 'nb-card-title' }, t.meta.average),
            h('div', { className: 'nb-card-value' }, percent(summary.average)),
            h('div', { className: 'nb-card-note' }, `${summary.totalPoints} 个知识点 · 已复习 ${summary.reviewed} 个`)),
          h('div', { className: 'nb-card' },
            h('div', { className: 'nb-card-title' }, t.meta.due),
            h('div', { className: 'nb-card-value' }, String(summary.due)),
            h('div', { className: 'nb-card-note' }, '今天该回头看的')),
          h('div', { className: 'nb-card' },
            h('div', { className: 'nb-card-title' }, t.meta.streak),
            h('div', { className: 'nb-card-value' }, `${summary.streak} ${t.meta.days}`),
            h('div', { className: 'nb-card-note' }, `累计 ${summary.sessions} 次记录 · ${summary.minutes} ${t.meta.minutes}`)),
          h('div', { className: 'nb-card' },
            h('div', { className: 'nb-card-title' }, '最近 14 天'),
            h('div', { className: 'nb-bar-label', style: { marginTop: '2px' } }, usesMinutes ? '按学习时长（分钟）' : '按记录的知识点数量'),
            recent.length > 0
              ? h('div', { className: 'nb-bars' }, recent.map(day => h('div', {
                key: day.day,
                style: { flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' },
                title: `${day.day} · ${day.points} 个知识点${day.minutes ? ` · ${day.minutes} 分钟` : ''}`,
              },
              h('div', { className: 'nb-bar', style: { height: `${Math.max(4, Math.round((barValue(day) / maxBar) * 100))}%`, opacity: barValue(day) > 0 ? 0.8 : 0.25 } }),
              h('div', { className: 'nb-bar-label' }, day.day.slice(8)))))
              : h('div', { className: 'nb-card-note' }, t.meta.noReport)),
        ),
        h('div', { className: 'nb-card' },
          h('div', { className: 'nb-rowline' },
            h('span', { className: 'nb-card-title' }, '掌握度分布'),
            h('span', { className: 'nb-spacer' }),
            h('span', { className: 'nb-muted', style: { fontSize: '11px' } }, `${summary.totalPoints} 个知识点`)),
          h('div', { style: { marginTop: '10px' } }, h(Meter, { summary })),
          h('div', { className: 'nb-meter-legend', style: { marginTop: '8px' } },
            bands.map(([key, value, color]) => h('span', { key },
              h('i', { style: { background: color } }), `${t.bands[key]} ${value}`)))),
        h('div', { className: 'nb-card' },
          h('div', { className: 'nb-card-title' }, '资料覆盖 · 哪些页还没进过记录'),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '10px' } },
            coverageList.map(item => {
              const done = item.covered
              const total = item.pageCount || 1
              const weakPages = new Set(item.weakPages || [])
              const duePages = new Set(item.duePages || [])
              const coveredPages = new Set(item.coveredPages || [])
              return h('div', { key: item.materialId },
                h('div', { className: 'nb-rowline' },
                  h('span', { style: { fontSize: '12px', fontWeight: 500 } }, item.materialName),
                  h('span', { className: 'nb-spacer' }),
                  h('span', { className: 'nb-muted', style: { fontSize: '11px' } }, t.meta.reachedOf.replace('{a}', String(done)).replace('{b}', String(total)))),
                h('div', { className: 'nb-pages', style: { marginTop: '6px' } },
                  (notebook.materials.find(material => material.id === item.materialId)?.pages || []).slice(0, 200).map(page => {
                    const state = weakPages.has(page.number) ? ' weak' : coveredPages.has(page.number) ? ' covered' : duePages.has(page.number) ? ' due' : ''
                    return h('button', {
                      key: page.number,
                      type: 'button',
                      className: `nb-page${state}`,
                      title: `第 ${page.number} 页${weakPages.has(page.number) ? ' · 薄弱' : coveredPages.has(page.number) ? ' · 已记录' : ' · 还没记录'}`,
                      onClick: () => onOpenCitation({ materialId: item.materialId, materialName: item.materialName, page: page.number }),
                    }, page.number)
                  })),
                h('div', { className: 'nb-meter-legend', style: { marginTop: '6px' } },
                  h('span', null, h('i', { style: { background: 'color-mix(in srgb,var(--dsw-alias-brand-primary) 60%,transparent)' } }), '已记录'),
                  h('span', null, h('i', { style: { background: 'color-mix(in srgb,var(--dsw-alias-state-error-primary) 60%,transparent)' } }), '薄弱'),
                  h('span', null, `${Math.max(0, total - done)} 页还没进过记录`)),
              )
            }))),
        h('div', { className: 'nb-card' },
          h('div', { className: 'nb-card-title' }, '需要加强'),
          plan && plan.weakPoints.length > 0
            ? h('div', { className: 'nb-list', style: { marginTop: '6px' } },
              plan.weakPoints.map(point => h('div', { key: point.id, className: 'nb-list-row' },
                h('span', { className: 'nb-dot', style: { background: 'var(--dsw-alias-state-error-primary)' } }),
                h('div', { className: 'nb-list-main' },
                  h('div', { className: 'nb-list-title' }, point.title),
                  h('div', { className: 'nb-list-meta' },
                    `${point.materialName} 第 ${pageList(point.pages)} 页 · 掌握 ${percent(point.strength)}`)),
                h('button', {
                  type: 'button',
                  className: 'nb-btn tiny ghost',
                  onClick: () => onOpenCitation({ materialId: point.materialId, materialName: point.materialName, page: (point.pages || [1])[0] }),
                }, '看原文'))))
            : h('div', { className: 'nb-card-note', style: { marginTop: '6px' } }, t.meta.noWeak)),
        h('div', { className: 'nb-card' },
          h('div', { className: 'nb-rowline' },
            h('span', { className: 'nb-card-title' }, '今天该复习'),
            h('span', { className: 'nb-spacer' }),
            h('button', { type: 'button', className: 'nb-btn tiny', disabled: makingQuiz, onClick: onMakeQuiz },
              makingQuiz ? t.actions.quizzing : t.actions.quiz)),
          plan && plan.duePoints.length > 0
            ? h('div', { className: 'nb-list', style: { marginTop: '6px' } },
              plan.duePoints.map(point => h('div', { key: point.id, className: 'nb-list-row' },
                h('span', { className: 'nb-dot', style: { background: 'var(--dsw-alias-state-warn-primary)' } }),
                h('div', { className: 'nb-list-main' },
                  h('div', { className: 'nb-list-title' }, point.title),
                  h('div', { className: 'nb-list-meta' }, `${point.materialName} 第 ${pageList(point.pages)} 页 · 对 ${point.hits} 错 ${point.misses}`)))))
            : h('div', { className: 'nb-card-note', style: { marginTop: '6px' } }, t.meta.noDue)),
        h('div', { className: 'nb-card' },
          h('div', { className: 'nb-card-title' }, t.meta.quizHistory),
          (notebook.quizzes || []).length === 0
            ? h('div', { className: 'nb-card-note', style: { marginTop: '6px' } }, '还没有小测')
            : h('div', { className: 'nb-list', style: { marginTop: '6px' } },
              [...(notebook.quizzes || [])].reverse().slice(0, 8).map(quiz => h('div', { key: quiz.id, className: 'nb-list-row' },
                h('span', { className: 'nb-dot', style: { background: quiz.correct !== undefined && quiz.correct === quiz.total ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-warn-primary)' } }),
                h('div', { className: 'nb-list-main' },
                  h('div', { className: 'nb-list-title' }, `${dayText(quiz.day)} · ${quiz.questions.length} 道`),
                  h('div', { className: 'nb-list-meta' }, quiz.status === 'open' ? '未做' : `答对 ${quiz.correct}/${quiz.total}`))))))
      ))
    }

    /* -------------------------------------------------------------- */
    /* Page                                                           */
    /* -------------------------------------------------------------- */

    function injectContext(props, ctx) {
      return h(NotebookPage, { ...props, ctx })
    }

    let activeCtx
    const LocaleContext = React.createContext('zh')
    function currentLocale() {
      return localeOf(activeCtx)
    }
    function useCopy() {
      const locale = React.useContext(LocaleContext)
      return TEXT[locale] || TEXT.zh
    }

    function NotebookPage(props) {
      const ctx = props.ctx
      activeCtx = ctx
      const [state, setState] = useState(null)
      const [missing, setMissing] = useState(false)
      const [loadError, setLoadError] = useState(null)
      const [activeId, setActiveId] = useState(null)
      const [tab, setTab] = useState('chat')
      const [busy, setBusy] = useState(null)
      const [flash, setFlash] = useState(null)
      const [draftTitle, setDraftTitle] = useState('')
      const [renaming, setRenaming] = useState(false)
      const [creating, setCreating] = useState(false)
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [sources, setSources] = useState(null)
      const [sourceWidth, setSourceWidth] = useState(() => {
        try {
          const saved = Number(localStorage.getItem('dsh.notebook.sourceWidth'))
          return Number.isFinite(saved) && saved >= 320 ? saved : 520
        } catch {
          return 520
        }
      })
      const drawerRef = useRef(null)
      const [dashboard, setDashboard] = useState(null)
      const [dashboardLoading, setDashboardLoading] = useState(false)
      const [quizBusy, setQuizBusy] = useState(null)
      const [uploadTarget, setUploadTarget] = useState({})
      const [folderPath, setFolderPath] = useState('')
      const [newFolder, setNewFolder] = useState('')
      const [locale, setLocale] = useState(() => localeOf(ctx))
      const fileInput = useRef(null)
      const alive = useRef(true)

      useEffect(() => {
        alive.current = true
        return () => {
          alive.current = false
        }
      }, [])

      useEffect(() => {
        if (!ctx || !ctx.locale || typeof ctx.locale.subscribe !== 'function') return undefined
        return ctx.locale.subscribe(() => setLocale(localeOf(ctx)))
      }, [])

      const t = TEXT[locale] || TEXT.zh

      const notebooks = state && Array.isArray(state.notebooks) ? state.notebooks : []
      const notebook = notebooks.find(item => item.id === activeId) || notebooks[0] || null

      const refresh = useCallback(async (options = {}) => {
        try {
          const value = await api('state')
          if (!alive.current) return value
          setState(value)
          setMissing(false)
          setLoadError(null)
          if (options.pick) setActiveId(options.pick)
          return value
        } catch (error) {
          if (!alive.current) return null
          if (error && error.code === 'missing') setMissing(true)
          else setLoadError(error && error.message ? error.message : String(error))
          return null
        }
      }, [])

      const loadDashboard = useCallback(async notebookId => {
        if (!notebookId) return
        setDashboardLoading(true)
        try {
          const value = await api(`dashboard?notebookId=${encodeURIComponent(notebookId)}`)
          if (alive.current) setDashboard(value)
        } catch (error) {
          if (!alive.current) return
          // Say it out loud: a silently empty dashboard looks like "no progress".
          if (error && error.code === 'missing') setMissing(true)
          else setFlash({ kind: 'error', text: `进度读取失败：${error.message}`, at: Date.now() })
        } finally {
          if (alive.current) setDashboardLoading(false)
        }
      }, [])

      useEffect(() => {
        void refresh()
      }, [refresh])

      useEffect(() => {
        if (!notebook) {
          setDashboard(null)
          return
        }
        void loadDashboard(notebook.id)
      }, [notebook && notebook.id])

      const flashNow = (kind, text) => setFlash({ kind, text, at: Date.now() })

      const createNotebook = async titleOverride => {
        const typed = (titleOverride === undefined ? draftTitle : titleOverride).trim()
        const title = typed || t.status.untitled
        setBusy('notebook')
        try {
          const value = await api('notebooks', { method: 'POST', body: { title } })
          setState({ notebooks: value.notebooks })
          setActiveId(value.notebook.id)
          setCreating(false)
          setDraftTitle('')
          // A one-click new notebook lands with a placeholder name: open the
          // rename field so the learner names it right away.
          if (!typed) {
            setDraftTitle(value.notebook.title)
            setRenaming(true)
          }
          flashNow('ok', t.status.saved)
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const renameNotebook = async () => {
        if (!notebook || !draftTitle.trim()) return
        setBusy('rename')
        try {
          const value = await api('notebooks', { method: 'PATCH', body: { id: notebook.id, title: draftTitle.trim() } })
          await refresh()
          setRenaming(false)
          setDraftTitle('')
          flashNow('ok', t.status.saved)
          void value
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const deleteNotebook = async () => {
        if (!notebook) return
        if (!confirmDelete) {
          setConfirmDelete(true)
          setTimeout(() => setConfirmDelete(false), 4500)
          return
        }
        setConfirmDelete(false)
        setBusy('delete')
        try {
          const value = await api(`notebooks?id=${encodeURIComponent(notebook.id)}`, { method: 'DELETE' })
          setState({ notebooks: value.notebooks })
          setActiveId(null)
          setDashboard(null)
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const uploadFiles = async (files, target = {}) => {
        if (!notebook || files.length === 0) return
        setBusy('upload')
        const failures = []
        let last = null
        for (const file of files) {
          if (file.size > MAX_UPLOAD_BYTES) {
            failures.push(`${file.name}：超过 80MB`)
            continue
          }
          try {
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(String(reader.result || '').split(',').pop() || '')
              reader.onerror = () => reject(reader.error || new Error('读取失败'))
              reader.readAsDataURL(file)
            })
            last = await api('materials', {
              method: 'POST',
              body: { notebookId: notebook.id, name: fileNameOf(file), data, folder: target.folder },
            })
          } catch (error) {
            failures.push(`${file.name}：${error.message}`)
          }
        }
        await refresh()
        void loadDashboard(notebook.id)
        setBusy(null)
        if (last) {
          const where = last.material.folder || '根目录'
          flashNow('ok', `${t.status.uploadOk}：${last.material.name}（${last.material.pageCount} 页，p${last.material.pageStart}–p${last.material.pageEnd}）→ ${where}`)
        }
        if (failures.length > 0) flashNow('error', `${t.status.uploadFailed}：${failures.join('；')}`)
      }

      const removeMaterial = async material => {
        setBusy('material')
        try {
          const value = await api(`materials?notebookId=${encodeURIComponent(notebook.id)}&materialId=${encodeURIComponent(material.id)}`, { method: 'DELETE' })
          await refresh()
          void loadDashboard(notebook.id)
          void value
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const pickFiles = target => {
        setUploadTarget(target || {})
        if (fileInput.current) fileInput.current.click()
      }

      const moveMaterial = async (material, patch) => {
        setBusy('material')
        try {
          await api('materials', { method: 'PATCH', body: { notebookId: notebook.id, materialId: material.id, ...patch } })
          await refresh()
          void loadDashboard(notebook.id)
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const createFolder = async () => {
        const name = newFolder.trim().replace(/^\/+|\/+$/g, '')
        if (!name) return
        const path = folderPath ? `${folderPath}/${name}` : name
        setBusy('folder')
        try {
          await api('notebooks/folders', { method: 'POST', body: { notebookId: notebook.id, folder: path } })
          await refresh()
          setNewFolder('')
          setFolderPath(path)
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const ask = async question => {
        if (!notebook) return
        setBusy('chat')
        try {
          const value = await api('chat', { method: 'POST', body: { notebookId: notebook.id, question } })
          if (value.error) flashNow('error', value.error)
          await refresh()
          void loadDashboard(notebook.id)
          if (value.questions && value.questions.length > 0) setTab('quiz')
        } catch (error) {
          flashNow('error', `${t.status.chatFailed}：${error.message}`)
        } finally {
          setBusy(null)
        }
      }

      const report = async payload => {
        if (!notebook) return
        setBusy('report')
        const points = payload.points.map(point => ({
          title: point.title,
          pages: point.pages,
          material: point.materialId
            ? ((notebook.materials.find(material => material.id === point.materialId) || {}).name || '')
            : '',
        }))
        try {
          const value = await api('study', { method: 'POST', body: { notebookId: notebook.id, points, note: payload.note, minutes: payload.minutes } })
          await refresh()
          void loadDashboard(notebook.id)
          if (payload.skipQuiz) {
            flashNow('ok', t.status.reportOkNoQuiz)
            setBusy(null)
            return
          }
          const plan = value.plan
          const titles = (plan.todayPoints || []).map(point => `${point.title}（${point.materialName} 第 ${pageList(point.pages)} 页）`).join('；')
          const due = (plan.duePoints || []).map(point => point.title).join('；')
          const request = [
            '请根据我刚记录的学习内容出小测。',
            `今天记录的知识点：${titles || '（见记录）'}。`,
            due ? `到期需要复习的知识点：${due}。` : '',
            plan.candidatePages && plan.candidatePages.length > 0
              ? `可用资料页：${plan.candidatePages.map(page => `《${page.materialName}》第 ${page.page} 页`).join('、')}。`
              : '现在可用的资料页见工具返回。',
            '只用这些资料页出 3–6 道题，题面与答案都必须在资料里找得到，题后标【《资料名》第 N 页】。',
          ].filter(Boolean).join('\n')
          const answer = await api('chat', { method: 'POST', body: { notebookId: notebook.id, question: request, display: '记录今天的学习，出小测' } })
          await refresh()
          void loadDashboard(notebook.id)
          if (answer.error) {
            flashNow('warn', `已经记录今天的 ${points.length} 条知识点，但出题失败：${answer.error}。可以到「小测」再点一次。`)
            setTab('quiz')
          } else if (answer.questions && answer.questions.length > 0) {
            flashNow('ok', t.status.reportOk.replace('{n}', String(answer.questions.length)))
            setTab('quiz')
          } else {
            flashNow('warn', '已经记录，但这次没解析出题目，可以到「小测」再点一次出题')
            setTab('quiz')
          }
        } catch (error) {
          // Only a failed report keeps the form; a failed quiz is not re-recorded.
          flashNow('error', error.message)
          throw error
        } finally {
          setBusy(null)
        }
      }

      const makeQuiz = async () => {
        if (!notebook) return
        setQuizBusy(true)
        setBusy('chat')
        setTab('quiz')
        try {
          const value = await api('plan', { method: 'POST', body: { notebookId: notebook.id } }).catch(() => null)
          const plan = value || dashboard && dashboard.plan || null
          const titles = plan && plan.todayPoints ? plan.todayPoints.map(point => point.title).join('；') : ''
          const due = plan && plan.duePoints ? plan.duePoints.map(point => point.title).join('；') : ''
          const request = [
            '请出小测。',
            titles ? `今天记录的知识点：${titles}。` : '',
            due ? `到期需要复习的知识点：${due}。` : '',
            plan && plan.candidatePages && plan.candidatePages.length > 0
              ? `可用资料页：${plan.candidatePages.map(page => `《${page.materialName}》第 ${page.page} 页`).join('、')}。`
              : '',
            '只用资料出 3–6 道题，题面与答案都必须在资料里找得到，题后标【《资料名》第 N 页】。',
          ].filter(Boolean).join('\n')
          const answer = await api('chat', { method: 'POST', body: { notebookId: notebook.id, question: request, display: '出小测' } })
          await refresh()
          void loadDashboard(notebook.id)
          if (answer.error) flashNow('warn', answer.error)
          else if (!answer.questions || answer.questions.length === 0) flashNow('warn', '这次没解析出题目，换一次试试？')
          else flashNow('ok', t.status.reportOk.replace('{n}', String(answer.questions.length)))
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setQuizBusy(null)
          setBusy(null)
        }
      }

      const reviewQuiz = async (quiz, results) => {
        if (!notebook) return
        setBusy('review')
        try {
          const value = await api('quiz/review', { method: 'POST', body: { notebookId: notebook.id, quizId: quiz.id, results } })
          await refresh()
          void loadDashboard(notebook.id)
          flashNow('ok', `${t.status.quizOk}：${value.correct}/${value.total}`)
        } catch (error) {
          flashNow('error', error.message)
        } finally {
          setBusy(null)
        }
      }

      const openCitation = async citation => {
        if (!notebook) return
        try {
          const value = await api(`text?notebookId=${encodeURIComponent(notebook.id)}&materialId=${encodeURIComponent(citation.materialId)}&page=${citation.page}`)
          const material = (notebook.materials || []).find(item => item.id === citation.materialId)
          setSources({
            ...citation,
            text: value.text,
            note: material && material.notes && material.notes.length > 0 ? material.notes.join('；') : undefined,
          })
        } catch (error) {
          flashNow('error', error.message)
        }
      }

      const loadPage = async (material, page) => {
        await openCitation({ materialId: material.id, materialName: material.name, page })
      }

      useEffect(() => {
        if (!sources) return undefined
        const onKey = event => {
          if (event.key === 'Escape') setSources(null)
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [sources])

      // Remember the reader width so the drawer opens the same size next time.
      useEffect(() => {
        const timer = setTimeout(() => {
          try {
            localStorage.setItem('dsh.notebook.sourceWidth', String(sourceWidth))
          } catch {
            /* Private mode: the width just won't persist. */
          }
        }, 200)
        return () => clearTimeout(timer)
      }, [sourceWidth])

      const startResize = event => {
        event.preventDefault()
        const drawer = drawerRef.current
        if (!drawer) return
        const right = drawer.getBoundingClientRect().right
        const bodyWidth = drawer.parentElement ? drawer.parentElement.getBoundingClientRect().width : window.innerWidth
        const max = Math.max(360, Math.min(960, bodyWidth - 340))
        const onMove = moveEvent => {
          setSourceWidth(Math.min(max, Math.max(320, right - moveEvent.clientX)))
        }
        const onUp = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          document.body.style.cursor = ''
        }
        document.body.style.cursor = 'col-resize'
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      const exportJson = () => {
        if (!notebook) return
        try {
          const blob = new Blob([JSON.stringify(notebook, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = `${notebook.title || 'notebook'}.json`
          anchor.click()
          setTimeout(() => URL.revokeObjectURL(url), 2000)
        } catch (error) {
          flashNow('error', error.message)
        }
      }

      /* ---- render ---- */

      if (missing) {
        return h('div', { className: 'nb-root' },
          h('div', { className: 'nb-scroll' },
            h('div', { className: 'nb-wrap' },
              h('div', { className: 'nb-empty' },
                h('h3', { className: 'nb-empty-title' }, t.status.missing),
                h('p', { className: 'nb-empty-body' }, t.status.missingNote)))))
      }

      if (!state) {
        return h('div', { className: 'nb-root' },
          h('div', { className: 'nb-scroll' },
            h('div', { className: 'nb-wrap' },
              h('div', { className: 'nb-busy' }, h('span', { className: 'nb-spin' }), t.status.reading),
              loadError ? h('div', { className: 'nb-flash error' }, loadError) : null)))
      }

      const summary = dashboard && dashboard.summary ? dashboard.summary : null
      const plan = dashboard && dashboard.plan ? dashboard.plan : null
      const tabs = [
        ['chat', t.tabs.chat, (notebook && notebook.messages ? notebook.messages.length : 0) || null],
        ['materials', t.tabs.materials, notebook && notebook.materials ? notebook.materials.length : null],
        ['report', t.tabs.report, null],
        ['quiz', t.tabs.quiz, notebook && notebook.quizzes ? notebook.quizzes.filter(quiz => quiz.status === 'open').length || null : null],
        ['progress', t.tabs.progress, null],
      ]

      let body
      if (!notebook) {
        body = h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
          h('div', { className: 'nb-empty' },
            h('h3', { className: 'nb-empty-title' }, t.empty.noNotebookTitle),
            h('p', { className: 'nb-empty-body' }, t.empty.noNotebookBody)),
          creating
            ? h('div', { className: 'nb-card' },
              h('div', { className: 'nb-form' },
                h('input', {
                  className: 'nb-input',
                  autoFocus: true,
                  placeholder: `例如：检验综合（${new Date().getFullYear()} 考研）`,
                  value: draftTitle,
                  onChange: event => setDraftTitle(event.target.value),
                  onKeyDown: event => {
                    if (event.key === 'Enter') void createNotebook()
                  },
                }),
                h('div', { className: 'nb-cta-row' },
                  h('button', { type: 'button', className: 'nb-btn primary', disabled: busy === 'notebook', onClick: () => { void createNotebook() } }, t.actions.save),
                  h('button', { type: 'button', className: 'nb-btn ghost', onClick: () => setCreating(false) }, t.actions.cancel))))
            : h('div', { className: 'nb-cta-row' },
              h('button', { type: 'button', className: 'nb-btn primary', onClick: () => setCreating(true) }, t.actions.newNotebook)),
        ))
      } else if (tab === 'chat') {
        body = h(ChatTab, {
          notebook,
          busy: busy === 'chat',
          onAsk: ask,
          onOpenCitation: openCitation,
          onGoMaterials: () => setTab('materials'),
        })
      } else if (tab === 'materials') {
        const materials = notebook.materials || []
        const folders = [...(notebook.folders || [])]
        for (const material of materials) {
          if (material.folder && !folders.includes(material.folder)) folders.push(material.folder)
        }
        // Immediate children of the open path; '' is the notebook root.
        const children = folders
          .filter(path => path && path.includes('/') ? path.slice(0, path.lastIndexOf('/')) === folderPath : folderPath === '' && !path.includes('/'))
          .filter(path => path !== '')
          .sort()
        const here = materials.filter(material => (material.folder || '') === folderPath)
        const subtree = path => materials.filter(material => material.folder === path || (material.folder || '').startsWith(`${path}/`))
        const crumbs = folderPath ? folderPath.split('/') : []
        const cards = children.map(path => {
          const items = subtree(path)
          const pages = items.reduce((sum, material) => sum + material.pageCount, 0)
          const nested = folders.filter(folder => folder.startsWith(`${path}/`) && !folder.slice(path.length + 1).includes('/')).length
          const name = path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : path
          return h('button', {
            key: path,
            type: 'button',
            className: 'nb-folder-card',
            onClick: () => {
              setFolderPath(path)
              setUploadTarget({})
            },
          },
          h(FolderIcon, { size: 44 }),
          h('span', { className: 'nb-folder-card-name', title: path }, name),
          h('span', { className: 'nb-folder-card-meta' }, `${items.length} 份 · ${pages} 页`),
          h('span', { className: 'nb-folder-card-meta' }, nested > 0 ? `${nested} 个子文件夹` : (items.length === 0 ? '空文件夹' : '无子文件夹')))
        })
        body = h('div', { className: 'nb-scroll' }, h('div', { className: 'nb-wrap' },
          h('input', {
            ref: fileInput,
            type: 'file',
            accept: ACCEPT,
            multiple: true,
            style: { display: 'none' },
            onChange: event => {
              const files = [...(event.target.files || [])]
              event.target.value = ''
              void uploadFiles(files, uploadTarget)
            },
          }),
          h('div', { className: 'nb-crumbs' },
            h('button', { type: 'button', className: 'nb-btn tiny ghost', onClick: () => setFolderPath('') }, '全部文件夹'),
            crumbs.map((part, index) => {
              const path = crumbs.slice(0, index + 1).join('/')
              return h(React.Fragment, { key: path },
                h('span', { className: 'nb-muted' }, '/'),
                h('button', {
                  type: 'button',
                  className: `nb-btn tiny ghost${index === crumbs.length - 1 ? ' active' : ''}`,
                  onClick: () => setFolderPath(path),
                }, part))
            }),
            h('span', { className: 'nb-spacer' }),
            h('button', {
              type: 'button',
              className: 'nb-btn primary tiny',
              disabled: Boolean(busy),
              onClick: () => pickFiles({ folder: folderPath }),
            }, busy === 'upload' ? t.actions.uploading : `＋ 添加资料到${folderPath ? '这里' : '自动归类'}`)),
          h('div', { className: 'nb-rowline' },
            h('span', { className: 'nb-hint' },
              folderPath
                ? `当前：${folderPath} · ${here.length} 份直接放在这里`
                : '文件夹按你的习惯自己建，可以多层；点文件夹逐层进入')),
          cards.length > 0 ? h('div', { className: 'nb-folders' }, cards) : null,
          here.length > 0
            ? h('div', { className: 'nb-folder-files' }, here.map(material => h(MaterialView, {
              key: material.id,
              material,
              busy: Boolean(busy),
              folders,
              onDelete: removeMaterial,
              onOpenPage: loadPage,
              onMove: moveMaterial,
            })))
            : h('div', { className: 'nb-hint', style: { padding: '6px 2px' } },
              children.length > 0 ? '这个文件夹里没有直接放资料，点上面的文件夹继续进入' : (folderPath ? '这个文件夹还是空的，点右上角添加资料' : '还没有资料，点右上角添加')),
          h('div', { className: 'nb-rowline' },
            h('input', {
              className: 'nb-input',
              placeholder: folderPath ? '在这个文件夹下新建子文件夹' : '新建文件夹（也可写 教材/上册 这样的层级）',
              value: newFolder,
              style: { maxWidth: '300px' },
              onChange: event => setNewFolder(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Enter') void createFolder()
              },
            }),
            h('button', { type: 'button', className: 'nb-btn', disabled: Boolean(busy) || !newFolder.trim(), onClick: createFolder }, '新建文件夹')),
        ))
      } else if (tab === 'report') {
        body = h(ReportTab, { notebook, onSubmit: report, busy: Boolean(busy), flash })
      } else if (tab === 'quiz') {
        body = h(QuizTab, {
          notebook,
          busy: Boolean(busy),
          onReview: reviewQuiz,
          onOpenCitation: openCitation,
          onMakeQuiz: makeQuiz,
          makingQuiz: quizBusy === true,
        })
      } else {
        body = h(ProgressTab, {
          notebook,
          dashboard,
          loading: dashboardLoading,
          onOpenCitation: openCitation,
          onMakeQuiz: makeQuiz,
          makingQuiz: quizBusy === true,
        })
      }

      const sourceMaterial = sources ? ((notebook && notebook.materials) || []).find(material => material.id === sources.materialId) : null

      return h(LocaleContext.Provider, { value: locale },
        h('div', { className: 'nb-root' },
        h('div', { className: 'nb-head' },
          h('div', { className: 'nb-head-mark' }, h(Icon, { size: 18 })),
          h('div', { className: 'nb-head-main' },
            h('div', { className: 'nb-title-row' },
              h('h2', { className: 'nb-title' }, notebook ? notebook.title : t.title),
              notebooks.length > 1
                ? h(SelectMenu, {
                  className: 'nb-picker-select',
                  value: notebook ? notebook.id : '',
                  options: notebooks.map(item => ({ value: item.id, label: item.title })),
                  title: '切换笔记本',
                  onChange: value => {
                    setActiveId(value)
                    setSources(null)
                    setDashboard(null)
                    setFolderPath('')
                  },
                })
                : null,
              notebook
                ? h('span', { className: 'nb-tag' }, `${(notebook.materials || []).length} 份资料 · ${(notebook.materials || []).reduce((sum, material) => sum + material.pageCount, 0)} 页`)
                : null,
            ),
            h('p', { className: 'nb-sub' }, notebook
              ? (summary ? `知识点 ${summary.totalPoints} · 待复习 ${summary.due} · 待加强 ${summary.weak}` : t.subtitle)
              : t.subtitle),
          ),
          h('div', { className: 'nb-head-actions' },
            renaming
              ? h(React.Fragment, null,
                h('input', {
                  className: 'nb-input',
                  autoFocus: true,
                  defaultValue: notebook ? notebook.title : '',
                  onChange: event => setDraftTitle(event.target.value),
                  onKeyDown: event => {
                    if (event.key === 'Enter') void renameNotebook()
                  },
                  style: { width: '180px' },
                }),
                h('button', { type: 'button', className: 'nb-btn primary tiny', onClick: renameNotebook }, t.actions.save),
                h('button', { type: 'button', className: 'nb-btn ghost tiny', onClick: () => { setRenaming(false); setDraftTitle('') } }, t.actions.cancel))
              : h(React.Fragment, null,
                h('button', {
                  type: 'button',
                  className: 'nb-btn primary',
                  disabled: busy === 'notebook',
                  onClick: () => {
                    setDraftTitle('')
                    void createNotebook('')
                  },
                }, t.actions.newNotebook),
                h('button', {
                  type: 'button',
                  className: 'nb-btn',
                  onClick: () => {
                    if (notebook) {
                      setDraftTitle(notebook.title)
                      setRenaming(true)
                    }
                  },
                  disabled: !notebook,
                }, t.actions.rename),
                h('button', {
                  type: 'button',
                  className: `nb-btn${confirmDelete ? ' danger' : ''}`,
                  disabled: !notebook || Boolean(busy),
                  title: t.status.confirm,
                  onClick: deleteNotebook,
                }, confirmDelete ? '确认删除笔记本' : t.actions.remove),
                h('button', { type: 'button', className: 'nb-btn ghost', onClick: exportJson, disabled: !notebook }, t.actions.exportJson)),
          ),
        ),
        h('div', { className: 'nb-tabs', role: 'tablist' },
          tabs.map(([id, label, count]) => h('button', {
            key: id,
            type: 'button',
            role: 'tab',
            'aria-selected': tab === id,
            className: `nb-tab${tab === id ? ' active' : ''}`,
            disabled: !notebook,
            onClick: () => setTab(id),
          }, label, count ? h('span', { className: 'nb-tab-count' }, String(count)) : null)),
        ),
        h('div', { className: `nb-body${sources ? ' nb-drawer-open' : ''}` },
          h('div', { className: 'nb-main' },
            flash
              ? h('div', { style: { margin: '12px 20px 0', flex: '0 0 auto' } }, h(Flash, { flash, onDismiss: () => setFlash(null) }))
              : null,
            body,
          ),
          sources
            ? h('div', { className: 'nb-drawer', ref: drawerRef, style: { width: `${sourceWidth}px` } },
              h('div', { className: 'nb-drawer-resize', onPointerDown: startResize, title: '拖动调整宽度（最小 320px）' },
                h('span', { className: 'nb-drawer-grip' })),
              h('div', { className: 'nb-drawer-head' },
                h('div', { className: 'nb-drawer-title' },
                  h('span', { className: 'nb-drawer-name', title: sources.materialName }, sources.materialName),
                  h('span', { className: 'nb-drawer-page' }, `第 ${sources.page} 页`)),
                h('div', { className: 'nb-rowline' },
                  h('button', {
                    type: 'button',
                    className: 'nb-btn tiny ghost',
                    disabled: !sourceMaterial || sources.page <= (sourceMaterial.pageStart || 1),
                    title: '上一页',
                    onClick: () => openCitation({ ...sources, page: sources.page - 1 }),
                  }, '← 上一页'),
                  h('button', {
                    type: 'button',
                    className: 'nb-btn tiny ghost',
                    disabled: !sourceMaterial || sources.page >= (sourceMaterial.pageEnd || sourceMaterial.pageCount),
                    title: '下一页',
                    onClick: () => openCitation({ ...sources, page: sources.page + 1 }),
                  }, '下一页 →'),
                  h('span', { className: 'nb-spacer' }),
                  h('button', { type: 'button', className: 'nb-btn tiny ghost', onClick: () => setSources(null) }, '收起原文'))),
              sources.note ? h('div', { className: 'nb-hint', style: { padding: '0 18px 6px' } }, sources.note) : null,
              h('div', { className: 'nb-drawer-body' },
                h('pre', { className: 'nb-drawer-text' }, sources.text || '（这一页没有文字层）')))
            : null,
          h('div', { className: 'nb-side' },
            h('div', { className: 'nb-side-head' },
              h('span', null, t.meta.materials),
              notebook
                ? h('span', { className: 'nb-rowline' },
                  h('span', { className: 'nb-muted' }, String((notebook.materials || []).length)),
                  h('button', { type: 'button', className: 'nb-btn tiny ghost', onClick: () => setTab('materials') }, '全部'))
                : null),
            h('div', { className: 'nb-side-scroll' },
              notebook
                ? (notebook.materials || []).length > 0
                  ? (() => {
                    const subjects = []
                    for (const material of notebook.materials) {
                      const subject = (material.folder || '根目录').split('/')[0]
                      if (!subjects.includes(subject)) subjects.push(subject)
                    }
                    return subjects.map(subject => {
                      const items = notebook.materials.filter(material => ((material.folder || '根目录').split('/')[0]) === subject)
                      return h(React.Fragment, { key: subject },
                        h('div', { className: 'nb-side-group' }, subject),
                        items.map(material => h('div', { key: material.id, className: 'nb-section' },
                          h('div', { className: 'nb-section-head' },
                            h('span', { className: 'nb-section-title', title: `${material.folder || '根目录'} · ${material.name}` },
                              material.name.length > 20 ? `${material.name.slice(0, 18)}…` : material.name),
                            h('span', { className: 'nb-mini-num' }, `${material.pageStart}–${material.pageEnd}`)),
                          h('div', { className: 'nb-pages', style: { padding: '8px 10px 10px', marginTop: 0 } },
                            (material.pages || []).slice(0, 24).map(page => h('button', {
                              key: page.number,
                              type: 'button',
                              className: 'nb-page',
                              title: `第 ${page.number} 页`,
                              onClick: () => {
                                void openCitation({ materialId: material.id, materialName: material.name, page: page.number })
                              },
                            }, page.number)),
                            (material.pages || []).length > 24
                              ? h('button', {
                                type: 'button',
                                className: 'nb-page',
                                style: { width: 'auto', padding: '0 5px' },
                                title: `共 ${material.pages.length} 页，打开「资料」查看全部页码`,
                                onClick: () => setTab('materials'),
                              }, `+${material.pages.length - 24}`)
                              : null))))
                    })
                  })()
                  : h('div', { className: 'nb-section' },
                    h('div', { className: 'nb-section-body' }, h('span', { className: 'nb-hint' }, '还没有资料。打开「资料」标签添加。')))
                : h('div', { className: 'nb-section' },
                  h('div', { className: 'nb-section-body' }, h('span', { className: 'nb-hint' }, '新建一个笔记本开始。'))),
              summary
                ? h('div', { className: 'nb-section' },
                  h('div', { className: 'nb-section-head' }, h('span', { className: 'nb-section-title' }, '掌握度')),
                  h('div', { className: 'nb-section-body' },
                    h('div', { className: 'nb-statline' },
                      h('span', { className: 'nb-stat-big' }, percent(summary.average)),
                      h('span', { className: 'nb-stat-label' }, `${summary.totalPoints} 个知识点`)),
                    h(Meter, { summary }),
                    h('div', { className: 'nb-mini' },
                      [['solid', summary.solid], ['weak', summary.weak], ['due', summary.due]].map(([key, value]) => h(MiniRow, {
                        key,
                        label: t.meta[key] || key,
                        value: summary.totalPoints > 0 ? value / summary.totalPoints : 0,
                        color: key === 'solid' ? 'var(--dsw-alias-state-success-primary)' : key === 'weak' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-warn-primary)',
                      })))))
                : null,
              plan
                ? h('div', { className: 'nb-section' },
                  h('div', { className: 'nb-section-head' }, h('span', { className: 'nb-section-title' }, '今天该复习')),
                  h('div', { className: 'nb-section-body' },
                    (plan.duePoints || []).length === 0
                      ? h('span', { className: 'nb-hint' }, t.meta.noDue)
                      : (plan.duePoints || []).slice(0, 6).map(point => h('div', { key: point.id, className: 'nb-mini-row' },
                        h('span', { className: 'nb-mini-name', title: point.title }, point.title),
                        h('span', { className: 'nb-tag due' }, `${pageList(point.pages)} 页`)))))
                : null,
            ),
          ),
        ),
        ),
      )
    }

    /* -------------------------------------------------------------- */
    /* Registration                                                   */
    /* -------------------------------------------------------------- */

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-notebook', '')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        }, 'dsh-notebook: styles')

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'notebook',
          order: 14,
          label: () => (localeOf(activeCtx || ctx) === 'en' ? TEXT.en.sidebarLabel : TEXT.zh.sidebarLabel),
        }, props => h(Icon, { size: props.size || 18 })))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'notebook',
        }, props => injectContext(props, ctx)))
      },
    }
  },
})