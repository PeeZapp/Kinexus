import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useCallback, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Btn } from '@/src/features/household/ui';
import { colors, radius, space } from '@/src/features/shell/theme';

type Props = {
  onScan: (barcode: string) => void;
  disabled?: boolean;
};

export function BarcodeScanPanel({ onScan, disabled }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const locked = useRef(false);

  const handleBarcode = useCallback(
    (result: BarcodeScanningResult) => {
      if (disabled || locked.current) return;
      const raw = String(result.data ?? '').trim();
      if (!raw) return;
      locked.current = true;
      setScanning(false);
      onScan(raw);
      setTimeout(() => {
        locked.current = false;
      }, 1500);
    },
    [disabled, onScan],
  );

  if (!scanning) {
    return (
      <Btn
        label="Scan with camera"
        onPress={() => {
          locked.current = false;
          setScanning(true);
        }}
        disabled={disabled}
      />
    );
  }

  if (!permission?.granted) {
    return (
      <View style={styles.block}>
        <Text style={styles.hint}>Camera access is needed to scan barcodes.</Text>
        <Btn label="Allow camera" onPress={() => void requestPermission()} />
        <Btn label="Cancel" variant="ghost" onPress={() => setScanning(false)} />
      </View>
    );
  }

  return (
    <View style={styles.block}>
      <View style={styles.cameraWrap}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'],
          }}
          onBarcodeScanned={handleBarcode}
        />
      </View>
      <Text style={styles.hint}>
        {Platform.OS === 'web' ? 'Point the camera at a barcode' : 'Point at a barcode'}
      </Text>
      <Btn label="Cancel scan" variant="ghost" onPress={() => setScanning(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: space.sm,
  },
  cameraWrap: {
    height: 220,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#000',
  },
  camera: {
    flex: 1,
  },
  hint: {
    color: colors.textDim,
    fontSize: 13,
  },
});
