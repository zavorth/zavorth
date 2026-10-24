import { Component, type ReactNode } from 'react'

export interface RichBoundaryProps {
  children: ReactNode
  fallback: ReactNode
  resetKey?: string
}

export class RichBoundary extends Component<RichBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(prev: RichBoundaryProps) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) {
      this.setState({ failed: false })
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
