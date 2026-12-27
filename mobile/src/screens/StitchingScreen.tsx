import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { MOBILE_COLORS } from '../theme/tokens';

export interface StitchingScreenProps {
  requests: Array<{ id: number; status: string }>;
  onNewRequest: () => void;
}

export function StitchingScreen({ requests, onNewRequest }: StitchingScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Custom Stitching</Text>
      <Pressable style={styles.button} onPress={onNewRequest} accessibilityRole="button">
        <Text style={styles.buttonText}>New stitching request</Text>
      </Pressable>
      <FlatList
        data={requests}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>Request #{item.id}</Text>
            <Text style={styles.status}>{item.status}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No stitching requests yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: MOBILE_COLORS.canvas },
  heading: { fontSize: 22, fontWeight: '700', color: MOBILE_COLORS.deep, marginBottom: 12 },
  button: {
    backgroundColor: MOBILE_COLORS.wine,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 14,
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
  status: { fontSize: 13, fontWeight: '600', color: MOBILE_COLORS.sageInk, marginTop: 4 },
  empty: { color: MOBILE_COLORS.muted, textAlign: 'center', marginTop: 24 },
});
