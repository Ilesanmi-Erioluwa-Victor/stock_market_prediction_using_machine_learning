if (typeof require('util').isNullOrUndefined !== 'function') {
  require('util').isNullOrUndefined = function (v) { return v === null || v === undefined; };
}

function loadTensorflow() {
  try {
    return {
      tf: require('@tensorflow/tfjs-node'),
      backendName: '@tensorflow/tfjs-node',
      nativeBindings: true
    };
  } catch (nativeError) {
    return {
      tf: require('@tensorflow/tfjs'),
      backendName: '@tensorflow/tfjs',
      nativeBindings: false,
      nativeError: nativeError.message
    };
  }
}

module.exports = { loadTensorflow };
