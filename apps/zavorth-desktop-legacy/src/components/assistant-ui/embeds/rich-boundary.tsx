import { Component, type ReactNode } from 'react'

export interface RichBoundaryProps {
  children: ReactNode
  fallback: ReactNode
  resetKey?: string
}

interface RichBoundaryState {
  hasEncounteredError: boolean
}

export class RichBoundary extends Component<RichBoundaryProps, RichBoundaryState> {
  public state: RichBoundaryState = { hasEncounteredError: false }

  public static getDerivedStateFromError(): RichBoundaryState {
    return { hasEncounteredError: true }
  }

  public componentDidUpdate(previousProps: RichBoundaryProps): void {
    const hasResetKeyChanged = previousProps.resetKey !== this.props.resetKey
    if (this.state.hasEncounteredError && hasResetKeyChanged) {
      this.setState({ hasEncounteredError: false })
    }
  }

  public render(): ReactNode {
    return this.state.hasEncounteredError ? this.props.fallback : this.props.children
  }
}
