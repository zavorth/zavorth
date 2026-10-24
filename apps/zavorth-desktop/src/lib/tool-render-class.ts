const FILE_MODIFICATION_TOOLS = new Set(['edit_file', 'patch', 'write_file'])

export function isFileEditTool(toolName: string): boolean {
  return FILE_MODIFICATION_TOOLS.has(toolName)
}

const INTERACTIVE_CARD_TOOLS = new Set(['clarify', 'delegate_task', 'image_generate'])

export const CONNECTION_CARD_KEY = 'manage_connections:card'

export function isCardTool(toolName: string): boolean {
  return (
    INTERACTIVE_CARD_TOOLS.has(toolName) ||
    toolName === CONNECTION_CARD_KEY ||
    isFileEditTool(toolName) ||
    toolName === 'manage_connections'
  )
}

const BACKGROUND_ACTIVITY_TOOLS = new Set(['react_to_message', 'todo', 'todo_list'])

export function isSilentTool(toolName: string): boolean {
  return BACKGROUND_ACTIVITY_TOOLS.has(toolName)
}
