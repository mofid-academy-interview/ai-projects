import type { ComponentPropsWithoutRef } from 'react';
import { ArrowLeft } from 'lucide-react';

export function FlowButtonChrome() {
  return (
    <span className="flow-chrome" aria-hidden="true">
      <ArrowLeft className="flow-arrow flow-arrow-in" />
      <span className="flow-fill" />
      <ArrowLeft className="flow-arrow flow-arrow-out" />
    </span>
  );
}

export function FlowButton({ className = '', children, type = 'button', ...props }: ComponentPropsWithoutRef<'button'>) {
  return (
    <button {...props} type={type} className={`button flow-button ${className}`}>
      <FlowButtonChrome />
      <span className="flow-label">{children}</span>
    </button>
  );
}
