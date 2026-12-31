import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected interface error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('KYA ErrorBoundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0A0B0E] text-[#ECEEF2] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#0F1115] border border-white/10 rounded-lg p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-[#E35656]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="text-base font-semibold">Workspace encountered an error</h1>
          </div>
          <p className="text-sm text-[#9BA3B4] leading-relaxed break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.assign('/dashboard');
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#ECEEF2] hover:bg-white text-[#0A0B0E] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Return to Overview
          </button>
        </div>
      </div>
    );
  }
}
