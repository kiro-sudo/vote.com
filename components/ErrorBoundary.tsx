'use client';

import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        displayMessage = `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'database'})`;
      }
    } catch {
      // Keep raw message if not structured FirestoreErrorInfo JSON
    }
    return { hasError: true, message: displayMessage };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 shadow-[0_24px_48px_rgba(15,23,42,0.12)]">
            <div className="w-14 h-14 rounded-2xl bg-[#FEE2E2] border border-[#F87171] text-[#B91C1C] flex items-center justify-center mb-5">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-3">
              Unable to complete request
            </h2>
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[12px] p-4 mb-6">
              <p className="text-base text-[#B91C1C] break-words">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="skylearn-btn-primary min-h-[56px] inline-flex items-center justify-center gap-2.5 px-6 py-3 text-base font-semibold"
            >
              <RotateCcw className="w-5 h-5" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
