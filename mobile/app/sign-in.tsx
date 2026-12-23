import { useLanguage } from '@/lib/language';
import { useRef, useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { Button, ErrorMessage, Field, Heading, Page, Panel, Subtitle } from '@/components/ui';
import { registerAccount, useAuth } from '@/lib/auth';

export default function SignInScreen() {
  const { t, locale, toggle } = useLanguage();
  const { signIn } = useAuth();
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) return;
    const passwordLength = [...password].length;
    if (registering && (passwordLength < 8 || passwordLength > 128)) {
      setError(t("Use at least 8 characters for your password."));
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    let created = false;

    try {
      if (registering) {
        await registerAccount({ displayName: name.trim(), email, password, locale });
        created = true;
        setRegistering(false);
      }
      await signIn({ email, password });
      setPassword('');
    } catch (failure) {
      const explanation = failure instanceof Error ? failure.message : 'Please try again.';
      setError(created ? `Your account was created. Sign in to continue. ${explanation}` : explanation);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const incomplete = !email.trim() || !password || (registering && !name.trim());

  return (
    <Page>
      <Button label={locale === 'en' ? 'မြန်မာ' : 'English'} secondary disabled={busy} onPress={toggle} />
      <Image source={require('../assets/images/eain-su-logo.png')} style={styles.logo} />
      <Heading>{registering ? t("Create an account") : t("Sign in to Eain Su")}</Heading>
      {registering ? <Subtitle>{t("Use at least 8 characters for your password.")}</Subtitle> : null}
      <Panel>
        {registering && <Field label={t("Display name")} value={name} onChangeText={setName} autoComplete="name" editable={!busy} />}
        <Field label={t("Email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!busy} />
        <Field label={t("Password")} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
          autoComplete={registering ? 'new-password' : 'current-password'} editable={!busy} />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button label={busy ? t("Please wait…") : registering ? t("Create account") : t("Sign in")} disabled={busy || incomplete}
          onPress={() => { void submit(); }} />
      </Panel>
      <Button label={registering ? t("Back to sign in") : t("Create an account")} secondary disabled={busy} onPress={() => {
        setRegistering(!registering);
        setError(null);
        setPassword('');
      }} />
    </Page>
  );
}

const styles = StyleSheet.create({
  logo: { width: 132, height: 132, alignSelf: 'center', borderRadius: 16 },
});
