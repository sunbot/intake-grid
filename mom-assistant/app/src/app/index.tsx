import { router } from 'expo-router';

import { HomeAction, ScreenLayout } from '@/components';
import { ko } from '@/copy/ko';

/** Screen 1, Home: four large labeled actions, nothing else (spec section 05). */
export default function Home() {
  return (
    <ScreenLayout title={ko.home.title}>
      <HomeAction icon="camera" label={ko.home.explain} onPress={() => router.push('/not-ready?feature=explain')} />
      <HomeAction icon="clock" label={ko.home.today} onPress={() => router.push('/not-ready?feature=today')} />
      <HomeAction
        icon="calendar"
        label={ko.home.nextAppointment}
        onPress={() => router.push('/not-ready?feature=appointment')}
      />
      <HomeAction
        icon="family"
        label={ko.home.familyHelp}
        onPress={() => router.push('/not-ready?feature=family-help')}
      />
    </ScreenLayout>
  );
}
