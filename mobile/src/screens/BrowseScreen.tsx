import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileProductSummary } from '../api/client';
import { formatPaise, MOBILE_COLORS } from '../theme/tokens';

export interface BrowseScreenProps {
  query: string;
  products: MobileProductSummary[];
  onQueryChange: (text: string) => void;
  onSearch: () => void;
  onSelectProduct: (productId: number) => void;
}

export function BrowseScreen({
  query,
  products,
  onQueryChange,
  onSearch,
  onSelectProduct,
}: BrowseScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Discover Styles</Text>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.input}
          placeholder="Search sarees, kurtis, lehengas..."
          placeholderTextColor={MOBILE_COLORS.muted}
          value={query}
          onChangeText={onQueryChange}
          onSubmitEditing={onSearch}
        />
        <Pressable style={styles.button} onPress={onSearch} accessibilityRole="button">
          <Text style={styles.buttonText}>Go</Text>
        </Pressable>
      </View>
      <FlatList
        data={products}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => onSelectProduct(item.id)}
            accessibilityRole="button"
          >
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.price}>{formatPaise(item.price_paise)}</Text>
            {item.shop_name ? <Text style={styles.meta}>{item.shop_name}</Text> : null}
          </Pressable>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No products found.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: MOBILE_COLORS.canvas },
  heading: { fontSize: 22, fontWeight: '700', color: MOBILE_COLORS.deep, marginBottom: 12 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: MOBILE_COLORS.line,
    backgroundColor: MOBILE_COLORS.surface,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: MOBILE_COLORS.ink,
  },
  button: {
    backgroundColor: MOBILE_COLORS.wine,
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  buttonText: { color: MOBILE_COLORS.white, fontWeight: '600' },
  card: {
    backgroundColor: MOBILE_COLORS.surface,
    borderColor: MOBILE_COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  title: { fontSize: 15, fontWeight: '600', color: MOBILE_COLORS.deep },
  price: { fontSize: 14, fontWeight: '700', color: MOBILE_COLORS.wine, marginTop: 4 },
  meta: { fontSize: 12, color: MOBILE_COLORS.muted, marginTop: 2 },
  empty: { color: MOBILE_COLORS.muted, textAlign: 'center', marginTop: 24 },
});
