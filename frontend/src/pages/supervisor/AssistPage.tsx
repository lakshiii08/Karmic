import PageHeader from '../../components/common/PageHeader';
import KarmicAssistPanel from '../../components/common/KarmicAssistPanel';

export default function SupervisorAssistPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Karmic Assist" description="Ask about any worker's attendance or wage figures in plain language, in Hindi or English." />
      <KarmicAssistPanel context={{ workerName: 'your workers' }} />
    </div>
  );
}
