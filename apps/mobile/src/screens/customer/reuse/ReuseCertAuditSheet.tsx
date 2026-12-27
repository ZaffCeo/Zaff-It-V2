import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { prettyDate } from '@/core/reuse/final/reuseFinal';
import { sellerStyles as S } from './reuseSellerStyles';

export type ReuseCertAuditSheetProps = {
  visible: boolean;
  listingId: string | null;
  onClose: () => void;
};

type CertData = {
  found?: boolean;
  id?: string;
  status?: string;
  condition_grade?: string | null;
  parts_report?: Record<string, unknown> | null;
  verdict?: string | null;
  issued_at?: string | null;
  expires_at?: string | null;
};

export const ReuseCertAuditSheet: React.FC<ReuseCertAuditSheetProps> = ({
  visible,
  listingId,
  onClose,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [data, setData] = useState<CertData | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!listingId || !isSupabaseConfigured()) {
      setFailed(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const reply = await withTimeout(
        supabase.rpc('reuse_certificate_for_listing', { p_listing_id: listingId }),
      );
      if (reply.error) throw reply.error;
      setData((reply.data as CertData) ?? null);
    } catch {
      setFailed(true);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    if (!visible) return;
    setData(null);
    void load();
  }, [visible, load]);

  const parts = data?.parts_report ? Object.entries(data.parts_report) : [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={S.safe ?? { flex: 1, backgroundColor: WARM.surface }}>
        <View style={S.head}>
          <Text style={S.headTitle}>{t.reuseCertAuditTitle}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t.reuseClose}
            style={S.iconBtn}
          >
            <Ionicons name="close" size={22} color={WARM.ink} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={WARM.cta} style={{ marginTop: 32 }} />
        ) : failed || !data || data.found === false ? (
          <View style={S.empty}>
            <Text style={S.emptyTitle}>{t.reuseCertAuditNoReport}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={S.scroll}>
            <Text style={S.profileName}>{t.reuseCertTested}</Text>
            {data.condition_grade ? (
              <Text style={S.profileMeta}>
                {t.reuseCertAuditCondition}: {data.condition_grade}
              </Text>
            ) : null}
            {data.verdict ? (
              <Text style={S.profileMeta}>
                {t.reuseCertAuditVerdict}: {data.verdict}
              </Text>
            ) : null}
            {data.issued_at ? (
              <Text style={S.profileMeta}>
                {t.reuseCertAuditIssuedOn}: {prettyDate(data.issued_at.slice(0, 10), language)}
              </Text>
            ) : null}
            {data.expires_at ? (
              <Text style={S.profileMeta}>
                {t.reuseCertAuditValidUntil}: {prettyDate(data.expires_at.slice(0, 10), language)}
              </Text>
            ) : null}
            <Text style={S.profileMeta}>{t.reuseCertExpert}</Text>

            {parts.length > 0 ? (
              <>
                <Text style={S.sectionTitle}>{t.reuseCertAuditParts}</Text>
                {parts.map(([key, value]) => (
                  <View key={key} style={S.reviewCard}>
                    <Text style={S.reviewName}>{key}</Text>
                    <Text style={S.reviewBody}>{String(value)}</Text>
                  </View>
                ))}
              </>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
};
