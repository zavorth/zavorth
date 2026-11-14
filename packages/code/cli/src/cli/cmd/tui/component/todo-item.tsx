import { useTheme } from "../context/theme"
import { MARK } from "../../../status"

export interface TodoItemProps {
  status: string
  content: string
}

export function TodoItem(props: TodoItemProps) {
  const { theme } = useTheme()

  return (
    <box flexDirection="row" gap={0}>
      <text
        flexShrink={0}
        style={{
          fg: props.status === "in_progress" ? theme.primary : theme.textMuted,
        }}
      >
        [{props.status === "completed" ? MARK.ok : props.status === "in_progress" ? MARK.running : " "}]{" "}
      </text>
      <text
        flexGrow={1}
        wrapMode="word"
        style={{
          fg: props.status === "in_progress" ? theme.primary : theme.textMuted,
        }}
      >
        {props.content}
      </text>
    </box>
  )
}
