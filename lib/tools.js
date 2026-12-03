/**
 * dsh-notebook — model-facing tools.
 *
 * Four narrow tools, all reading the same Host service the page uses. They are
 * registered globally so the main conversation can answer from a notebook too,
 * and the notebook's own agent gets exactly these plus nothing else.
 */

/** A JSON-Schema object-rooted parameter map, as the tool registry expects. */
const emptyObject = { type: 'object', properties: {}, additionalProperties: false }

function stringProperty(description) {
  return { type: 'string', description }
}

function numberProperty(description) {
  return { type: 'number', description }
}

function textBlocks(text) {
  return [{ type: 'text', text }]
}

/**
 * Render notebook progress as a short model-facing report.
 * @param summary - value returned by the Host service.
 */
function progressText(value) {
  const lines = []
  lines.push(`《${value.notebookTitle}》 · 知识点 ${value.totalPoints} 个，到期复习 ${value.due} 个，掌握不牢 ${value.weak} 个，已较稳 ${value.solid} 个。`)
  if (value.todayPoints && value.todayPoints.length > 0) {
    lines.push('')
    lines.push('今天报告的知识点：')
    for (const point of value.todayPoints) lines.push(`- ${point.title}（${point.materialName} 第 ${point.pages.join('、')} 页）`)
  }
  if (value.duePoints && value.duePoints.length > 0) {
    lines.push('')
    lines.push('到期需要复习：')
    for (const point of value.duePoints) lines.push(`- ${point.title}（${point.materialName} 第 ${point.pages.join('、')} 页，上次正确率 ${point.hits}/${point.hits + point.misses}）`)
  }
  if (value.weakPoints && value.weakPoints.length > 0) {
    lines.push('')
    lines.push('掌握最弱：')
    for (const point of value.weakPoints) lines.push(`- ${point.title}（${point.materialName} 第 ${point.pages.join('、')} 页）`)
  }
  if (value.candidatePages && value.candidatePages.length > 0) {
    lines.push('')
    lines.push('出题可用的资料页（题面和答案都必须落在这里）：')
    for (const page of value.candidatePages) {
      lines.push(`- 《${page.materialName}》第 ${page.page} 页${page.title ? `（${page.title}）` : ''}：${page.excerpt}`)
    }
  } else {
    lines.push('')
    lines.push('没有可出题的资料页：请先让用户上传资料，或换一个笔记本。')
  }
  return lines.join('\n')
}

/**
 * Build the four tool definitions.
 * @param service - notebook Host service created by `index.js`.
 * @returns ToolDefinition[] ready for `ctx.tools.register`.
 */
export function createNotebookTools(service) {
  const listTool = {
    name: 'notebook_list',
    description: 'List the user\'s study notebooks, their uploaded materials and pages. Use this first when the user refers to a notebook by name, or when you do not know a notebook id.',
    parameters: emptyObject,
    output: {
      schema: {
        type: 'object',
        properties: {
          notebooks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                materials: { type: 'array', items: { type: 'string' } },
                pages: { type: 'number' },
                points: { type: 'number' },
              },
              required: ['id', 'title'],
              additionalProperties: true,
            },
          },
        },
        required: ['notebooks'],
        additionalProperties: false,
      },
      render: (_args, value) => {
        if (!value.notebooks || value.notebooks.length === 0) return textBlocks('还没有笔记本。请先在左侧「笔记本」里新建一个并上传资料。')
        const lines = value.notebooks.map(notebook => `- ${notebook.title}（id: ${notebook.id}）资料 ${notebook.materials.length} 份，共 ${notebook.pages} 页，知识点 ${notebook.points} 个${notebook.materials.length ? `：${notebook.materials.join('；')}` : '，还没有资料'}`)
        return textBlocks(lines.join('\n'))
      },
    },
    async execute() {
      return { notebooks: service.listNotebooksForAgent() }
    },
  }

  const lookupTool = {
    name: 'notebook_lookup',
    description: 'Search the uploaded materials of one notebook and return the best matching pages with page numbers and short excerpts. Notebook answers may only cite pages returned by this tool or by notebook_page.',
    parameters: {
      type: 'object',
      properties: {
        notebookId: stringProperty('Notebook id from notebook_list.'),
        query: stringProperty('What to look for: the user\'s question, terms, or a topic name.'),
        limit: numberProperty('Maximum pages to return, 1-12. Default 6.'),
      },
      required: ['notebookId', 'query'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          notebookTitle: { type: 'string' },
          results: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                materialName: { type: 'string' },
                page: { type: 'number' },
                title: { type: 'string' },
                excerpt: { type: 'string' },
              },
              required: ['materialName', 'page', 'excerpt'],
              additionalProperties: true,
            },
          },
        },
        required: ['notebookTitle', 'results'],
        additionalProperties: false,
      },
      render: (_args, value) => {
        if (!value.results || value.results.length === 0) return textBlocks(`《${value.notebookTitle}》的资料里没有找到相关内容。请换关键词，或告诉用户资料里没有这一段。`)
        const lines = [`《${value.notebookTitle}》命中 ${value.results.length} 页：`]
        for (const hit of value.results) {
          lines.push('')
          lines.push(`【《${hit.materialName}》第 ${hit.page} 页】${hit.title ? `（${hit.title}）` : ''}`)
          lines.push(hit.excerpt)
        }
        return textBlocks(lines.join('\n'))
      },
    },
    async execute(args) {
      return service.lookup(args.notebookId, args.query, args.limit)
    },
  }

  const pageTool = {
    name: 'notebook_page',
    description: 'Read the full text of specific pages of one uploaded material, with page numbers. Use it when an excerpt is not enough or the user named pages.',
    parameters: {
      type: 'object',
      properties: {
        notebookId: stringProperty('Notebook id from notebook_list.'),
        material: stringProperty('Material name, or part of it. Omit when the notebook has one material.'),
        pages: stringProperty('Pages such as "3", "3-5" or "3,5,9".'),
        around: numberProperty('Extra pages to include before and after the selection, 0-2. Default 0.'),
      },
      required: ['notebookId'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          notebookTitle: { type: 'string' },
          pages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                materialName: { type: 'string' },
                page: { type: 'number' },
                text: { type: 'string' },
              },
              required: ['materialName', 'page', 'text'],
              additionalProperties: false,
            },
          },
        },
        required: ['notebookTitle', 'pages'],
        additionalProperties: false,
      },
      render: (_args, value) => {
        if (!value.pages || value.pages.length === 0) return textBlocks('没有找到匹配的页。请用 notebook_lookup 确认资料和页码。')
        const blocks = []
        for (const page of value.pages) blocks.push({ type: 'text', text: `【《${page.materialName}》第 ${page.page} 页】\n${page.text}` })
        return blocks
      },
    },
    async execute(args) {
      return service.readPages(args.notebookId, args.material, args.pages, args.around)
    },
  }

  const progressTool = {
    name: 'notebook_progress',
    description: 'Read or update one notebook\'s study progress. `study` records the knowledge points the learner reported today and returns what to quiz next; `due` only reads the review plan. Quiz questions and answers must come from the candidate pages this tool returns.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['study', 'due'], description: 'study: record today\'s reported learning. due: only read the plan.' },
        notebookId: stringProperty('Notebook id from notebook_list.'),
        points: {
          type: 'array',
          description: 'For action=study: the distinct knowledge points the learner said they studied today.',
          items: {
            type: 'object',
            properties: {
              title: stringProperty('One knowledge point, short and exam-shaped.'),
              material: stringProperty('Material name it comes from.'),
              pages: stringProperty('Pages such as "3" or "3-5".'),
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
        note: stringProperty('Optional short note about today\'s learning.'),
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => textBlocks(value),
    },
    async execute(args) {
      const value = args.action === 'study'
        ? service.recordStudy(args.notebookId, args.points || [], args.note)
        : service.progressPlan(args.notebookId)
      return progressText(value)
    },
  }

  return [listTool, lookupTool, pageTool, progressTool]
}