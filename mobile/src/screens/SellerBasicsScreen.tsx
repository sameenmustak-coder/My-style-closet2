import { StyleSheet, Text, View } from 'react-native';
import { formatPaise, MOBILE_COLORS } from '../theme/tokens';

export interface SellerBasicsScreenProps {
  shopName: string;
  grossSalesPaise: number;
  netEarningsPaise: number;
  tdsDeductedPaise: number;
  lowStockCount: number;
  ordersCount: number;
}

export function SellerBasicsScreen({
  shopName,
  grossSalesPaise,
  netEarningsPaise,
  tdsDeductedPaise,
  lowStockCount,
  ordersCount,
}: SellerBasicsScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Seller Tools</Text>
      <View style={styles.card}>
        <Text style={styles.title}>{shopName}</Text>
        <Text style={styles.row}>Orders: {ordersCount}</Text>
        <Text style={styles.row}>Gross sales: {formatPaise(grossSalesPaise)}</Text>
        <Text style={styles.row}>TDS (0.1% u/s 194-O): -{formatPaise(tdsDeductedPaise)}</Text>
        <Text style={styles.total}>Net earnings: {formatPaise(netEarningsPaise)}</Text>
        <Text style={styles.meta}>Low-stock alerts: {lowStockCount}</Text>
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
    gap: 6,
  },
  title: { fontSize: 17, fontWeight: '700', color: MOBILE_COLORS.deep, marginBottom: 4 },
  row: { fontSize: 14, color: MOBILE_COLORS.inkSoft },
  total: { fontSize: 17, fontWeight: '700', color: MOBILE_COLORS.wine, marginTop: 6 },
  meta: { fontSize: 12, color: MOBILE_COLORS.muted, marginTop: 4 },
});
