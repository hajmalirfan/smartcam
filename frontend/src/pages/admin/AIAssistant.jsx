import AIChat from '../../components/common/AIChat'

export default function AIAssistant() {
  return (
    <div className="patient-page ai-page">
      <AIChat variant="page" audience="admin" />
    </div>
  )
}
