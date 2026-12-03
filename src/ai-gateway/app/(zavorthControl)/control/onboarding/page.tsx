import { UnifiedOnboardingExperience } from './components/UnifiedOnboardingExperience';

const MODEL_PICKER_ENDPOINT = '/api/onboarding/model-picker';

export default function OnboardingPage() {
  return <UnifiedOnboardingExperience modelPickerEndpoint={MODEL_PICKER_ENDPOINT} />;
}
