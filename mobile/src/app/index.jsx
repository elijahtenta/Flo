import { Stack } from 'expo-router/stack';

import { OrderFlow } from '@/screens/order-flow';

export default function OrderFlowScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'BTC order flow' }} />
      <OrderFlow />
    </>
  );
}
