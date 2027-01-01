import { DocumentIcon } from '../common/icons'
import { useI18n } from '../../i18n/LanguageContext'
import { formatFileSize, isPdfFile } from '../../utils/imageUpload'

/**
 * Shows a preview of the selected image, or a document tile for PDFs.
 */
export default function ImagePreview({ file, previewUrl, source }) {
  const { t } = useI18n()
  const pdf = isPdfFile(file)
  const meta = isPdfFile(file)
    ? t('PDF document')
    : file.type === 'image/png'
      ? t('PNG image')
      : t('JPG image')

  return (
    <div className="image-preview">
      <div className={`image-preview__thumb${pdf ? ' image-preview__thumb--pdf' : ''}`}>
        {pdf || !previewUrl ? (
          <span className="image-preview__pdf">
            <DocumentIcon />
            <small>PDF</small>
          </span>
        ) : (
          <img src={previewUrl} alt={t('Preview of {name}', { name: file.name })} />
        )}
      </div>

      <div className="image-preview__meta">
        <span className="image-preview__badge">
          {source === 'camera' ? t('Camera photo') : t('Selected file')}
        </span>
        <strong title={file.name}>{file.name}</strong>
        <span>
          {meta} · {formatFileSize(file.size)}
        </span>
      </div>
    </div>
  )
}
