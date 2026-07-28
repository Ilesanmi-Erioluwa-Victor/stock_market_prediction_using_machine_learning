function loadTensorflow() {
  let nativeBindings = false;
  let nativeError = null;
  let backendName = '@tensorflow/tfjs';
  try {
    require.resolve('@tensorflow/tfjs-node');
    nativeBindings = true;
    backendName = '@tensorflow/tfjs-node';
  } catch (e) {
    nativeError = e ? e.message : 'not found';
  }
  return {
    tf: require('@tensorflow/tfjs'),
    backendName,
    nativeBindings,
    nativeError
  };
}

module.exports = { loadTensorflow };
