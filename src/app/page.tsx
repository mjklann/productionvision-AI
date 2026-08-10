import { WorkflowApp } from '@/components/WorkflowApp';
import { describeProviders } from '@/lib/ai/registry';
import { getConfig } from '@/lib/config';

/**
 * Server component: reads configuration (which providers are live, upload
 * limit) and hands the client component only the non-sensitive summary.
 * API keys never leave the server.
 */
export default function Page() {
  const config = getConfig();
  return (
    <main>
      <WorkflowApp providers={describeProviders()} maxUploadBytes={config.limits.maxUploadBytes} />
    </main>
  );
}
