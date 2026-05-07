import { Component, type ReactNode, type ErrorInfo } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  elementName?: string;
}

interface State {
  hasError: boolean;
  retryCount: number;
}

export class ElementErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, retryCount: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error(`[ElementError] ${this.props.elementName ?? "unknown"}`, error, info.componentStack);
    }
  }

  render() {
    if (!this.state.hasError) {
      return <div key={this.state.retryCount}>{this.props.children}</div>;
    }

    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30">
        <div className="text-center">
          <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-red-500" />
          <p className="text-sm font-medium text-red-700 dark:text-red-400">
            {this.props.elementName ? `"${this.props.elementName}" failed to render` : "Element failed to render"}
          </p>
          <button
            onClick={() => this.setState((prev) => ({ hasError: false, retryCount: prev.retryCount + 1 }))}
            className="mt-2 inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
          >
            <RotateCcw className="h-3 w-3" />
            Retry
          </button>
        </div>
      </div>
    );
  }
}
