// Zaff-It V2 · CodeRabbit full-repo audit changeset (PR #59) — brief: docs/CODERABBIT_AUDIT_REQUEST.md
import React from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from './stubs/safe-area';
import { LoginOtpScreen } from '../../src/screens/customer/LoginOtpScreen';
const root = createRoot(document.getElementById('root')!);
root.render(<SafeAreaProvider><LoginOtpScreen /></SafeAreaProvider>);
