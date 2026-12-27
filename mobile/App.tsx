import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { BrowseScreen } from './src/screens/BrowseScreen';
import { CartCheckoutScreen } from './src/screens/CartCheckoutScreen';
import { OrderTrackingScreen } from './src/screens/OrderTrackingScreen';
import { SellerBasicsScreen } from './src/screens/SellerBasicsScreen';
import { StitchingScreen } from './src/screens/StitchingScreen';
import { MOBILE_COLORS } from './src/theme/tokens';

type MobileTab = 'browse' | 'cart' | 'tracking' | 'stitching' | 'seller';

const TABS: Array<{ id: MobileTab; label: string }> = [
  { id: 'browse', label: 'Browse' },
  { id: 'cart', label: 'Cart' },
  { id: 'tracking', label: 'Track' },
  { id: 'stitching', label: 'Stitch' },
  { id: 'seller', label: 'Seller' },
];

export default function App() {
  const [tab, setTab] = useState<MobileTab>('browse');
  const [query, setQuery] = useState('');

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.brand}>My Style Closet</Text>
      </View>

      <View style={styles.body}>
        {tab === 'browse' ? (
          <BrowseScreen
            query={query}
            products={[]}
            onQueryChange={setQuery}
            onSearch={() => {}}
            onSelectProduct={() => {}}
          />
        ) : null}
        {tab === 'cart' ? (
          <CartCheckoutScreen
            itemCount={0}
            subtotalPaise={0}
            totalPaise={0}
            hasAddress={false}
            onPlaceOrder={() => {}}
          />
        ) : null}
        {tab === 'tracking' ? <OrderTrackingScreen orders={[]} /> : null}
        {tab === 'stitching' ? <StitchingScreen requests={[]} onNewRequest={() => {}} /> : null}
        {tab === 'seller' ? (
          <SellerBasicsScreen
            shopName="My Shop"
            grossSalesPaise={0}
            netEarningsPaise={0}
            tdsDeductedPaise={0}
            lowStockCount={0}
            ordersCount={0}
          />
        ) : null}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              style={styles.tabItem}
              onPress={() => setTab(item.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: MOBILE_COLORS.canvas },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: MOBILE_COLORS.line,
    backgroundColor: MOBILE_COLORS.surface,
  },
  brand: { fontSize: 18, fontWeight: '700', color: MOBILE_COLORS.deep },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: MOBILE_COLORS.line,
    backgroundColor: MOBILE_COLORS.surface,
  },
  tabItem: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabLabel: { fontSize: 12, color: MOBILE_COLORS.muted, fontWeight: '500' },
  tabLabelActive: { color: MOBILE_COLORS.wine, fontWeight: '700' },
});
