import { createContext } from 'react';

export interface ToolApproval {
  toolCallId?: string;
  disabled: boolean;
  respond: (approved: boolean) => void;
}

export const ToolApprovalContext = createContext<ToolApproval | null>(null);
