import cv2
import os

data_dir = os.path.join(os.path.dirname(__file__), "data")
video_path = os.path.join(data_dir, "parking_video_fixed.mp4")
output_path = os.path.join(data_dir, "reference_frame.jpg")

print(f"Reading video from: {video_path}")
print(f"Video exists: {os.path.exists(video_path)}")

cap = cv2.VideoCapture(video_path)
if not cap.isOpened():
    print("Error: Cannot open video")
    exit(1)

ret, frame = cap.read()
cap.release()

if ret:
    cv2.imwrite(output_path, frame)
    print(f"Reference frame saved to: {output_path}")
else:
    print("Error: Cannot read frame from video")
