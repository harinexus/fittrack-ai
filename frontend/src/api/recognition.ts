import { apiClient } from './client'
import type { FoodRecognitionResult } from '../types/recognition'

export async function analyzeFoodImage(file: File): Promise<FoodRecognitionResult> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await apiClient.post<FoodRecognitionResult>(
    '/food-recognition/analyze',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 25000,
    },
  )
  return data
}
