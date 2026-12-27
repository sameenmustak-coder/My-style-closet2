import { FlatList, StyleSheet, Text, View } from 'react-native';
import { formatPaise, MOBILE_COLORS } from '../theme/tokens';

export interface OrderTrackingScreenProps {
  orders: Array<{ id: number; status: string; total_paise: number }>;
}

export function OrderTrackingScreen({ orders }: OrderTrackingScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Order Tracking</Text>
      <FlatList
        data={orders}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>Order #{item.id}</Text>
            <Text style={styles.status}>{item.status}</Text>
            <Text style={styles.meta}>{formatPaise(item.total_paise)}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No orders yet.</Text>}
      />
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
    padding: 14,
    marginBottom: 10,
  },
  title: { fontSize: 15, fontWeight: '600', color: MOBILE_COLORS.deep },
  status: { fontSize: 13, fontWeight: '600', color: MOBILE_COLORS.wine, marginTop: 4 },
  meta: { fontSize: 12, color: MOBILE_COLORS.muted, marginTop: 2 },
  empty: { color: MOBILE_COLORS.muted, textAlign: 'center', marginTop: 24 },
});
