import { SignInScreen } from '@ponti-studios/ui/native';
import type { Meta, StoryObj } from '@storybook/react-native';

const base = {
  onEmailChange: () => {},
  onCodeChange: () => {},
  onSendCode: () => {},
  onVerify: () => {},
  onChangeEmail: () => {},
};

const meta = { title: 'Auth/Sign in' } satisfies Meta;
export default meta;

export const Email: StoryObj = {
  render: () => <SignInScreen {...base} step="email" email="" code="" emailValid={false} />,
};

export const EmailReady: StoryObj = {
  render: () => <SignInScreen {...base} step="email" email="you@example.com" code="" emailValid />,
};

export const Code: StoryObj = {
  render: () => (
    <SignInScreen {...base} step="code" email="you@example.com" code="1234" resendSeconds={17} />
  ),
};

export const InvalidCode: StoryObj = {
  render: () => (
    <SignInScreen
      {...base}
      step="code"
      email="you@example.com"
      code="000000"
      problem="That code didn't work. Check it and try again."
      otpStatus="error"
    />
  ),
};
