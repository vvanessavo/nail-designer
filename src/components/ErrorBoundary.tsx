// A safety net around the whole app. If something goes wrong while the screen is being
// drawn, React would normally leave a blank white page. This shows a short message instead,
// with a way to try again or start a fresh design. Designs kept in My designs are never touched.
//
// This is the one class component in the app: React only lets a class catch these errors
// (there is no hook for it), and adding a library just for this isn't worth it.

import { Component, type ErrorInfo, type ReactNode } from 'react'
import { clearCurrentDesign } from '../storage'

type ErrorBoundaryProps = { children: ReactNode }
type ErrorBoundaryState = { crashed: boolean }

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { crashed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { crashed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the browser console, to help find the bug.
    console.error('The app crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    // The link may hold a shared design that caused the problem, so both buttons drop it.
    const reload = () => window.location.replace(window.location.pathname)
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center text-stone-700">
        <h1 className="text-xl font-bold text-stone-800">Something went wrong</h1>
        <p className="max-w-sm text-sm">
          Sorry, the nail designer hit a problem. Try again, or start a fresh design. Your designs in My
          designs are safe either way.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={reload}
            className="h-11 cursor-pointer rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 active:bg-rose-800"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => {
              clearCurrentDesign()
              reload()
            }}
            className="h-11 cursor-pointer rounded-xl border border-stone-300 px-4 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            Start a fresh design
          </button>
        </div>
      </div>
    )
  }
}

export default ErrorBoundary
