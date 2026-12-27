import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPaise, MOBILE_COLORS } from '../theme/tokens';

export interface CartCheckoutScreenProps {
  itemCount: number;
  subtotalPaise: number;
  totalPaise: number;
  hasAddress: boolean;
  onPlaceOrder: () => void;
}

export function CartCheckoutScreen({
  itemCount,
  subtotalPaise,
  totalPaise,
  hasAddress,
  onPlaceOrder,
}: CartCheckoutScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Cart & Checkout</Text>
      <View style={styles.card}>
        <Text style={styles.row}>Items: {itemCount}</Text>
        <Text style={styles.row}>Subtotal: {formatPaise(subtotalPaise)}</Text>
        <Text style={styles.total}>Total: {formatPaise(totalPaise)}</Text>
        <Text style={styles.meta}>
          {hasAddress ? 'Default delivery address selected.' : 'Add a delivery address to continue.'}
        </Text>
        <Pressable
          style={[styles.button, (!hasAddress || itemCount === 0) && styles.disabled]}
          disabled={!hasAddress || itemCount === 0}
          onPress={onPlaceOrder}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>Place order</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: MOBILE_COLORS.canvas },
  heading: { fontSize: 22, fontWeight: '700', color: MOBILE_COLORS.deep, marginBottom: 12 },
  card: {
    backgroundColor: MOBILE_COLORS.surface,
    borderColor: MOBILE_COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  row: { fontSize: 14, color: MOBILE_COLORS.inkSoft },
  total: { fontSize: 18, fontWeight: '700', color: MOBILE_COLORS.deep, marginTop: 4 },
  meta: { fontSize: 12, color: MOBILE_COLORS.muted, marginBottom: 8 },
  button: {
    backgroundColor: MOBILE_COLORS.wine,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  disabled: { opacity: 0.5 },
  buttonText: { color: MOBILE_COLORS.white, fontWeight: '600' },
});
