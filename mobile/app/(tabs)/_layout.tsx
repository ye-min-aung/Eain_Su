import { useLanguage } from '@/lib/language';
import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';

import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { ApartmentProvider } from '@/lib/apartments';

export default function TabLayout() {
  const { t } = useLanguage();
  const colorScheme = useColorScheme();

  return (
    <ApartmentProvider>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors[colorScheme].tabIconSelected,
        tabBarInactiveTintColor: Colors[colorScheme].tabIconDefault,
        tabBarStyle: {
          backgroundColor: Colors[colorScheme].card,
          borderTopColor: Colors[colorScheme].border,
        },
      }}
    >
      <Tabs.Screen name="community" options={{ href: null }} />
      <Tabs.Screen name="reports" options={{ href: null }} />
      <Tabs.Screen
        name="index"
        options={{
          title: t("Home"),
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: 'house.fill', android: 'home', web: 'home' }}
              tintColor={color}
              size={26}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: t("Chores"),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'checkmark.circle', android: 'checklist', web: 'checklist' }} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{ title: t("Expenses"), tabBarIcon: ({ color }) => (
          <SymbolView name={{ android: 'receipt_long', web: 'receipt_long' }} tintColor={color} size={26} />
        ) }}
      />
      <Tabs.Screen
        name="electricity"
        options={{ title: t("Power"), tabBarIcon: ({ color }) => (
          <SymbolView name={{ android: 'bolt', web: 'bolt' }} tintColor={color} size={26} />
        ) }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("Settings"),
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: 'gearshape.fill', android: 'settings', web: 'settings' }}
              tintColor={color}
              size={26}
            />
          ),
        }}
      />
    </Tabs>
    </ApartmentProvider>
  );
}
