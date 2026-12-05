package com.runnergizer.app.ui

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.runnergizer.app.R

/**
 * Android Health Connect 개인정보 및 권한 사용 목적 안내 액티비티.
 * 사용자가 시스템 Health Connect 설정에서 '개인정보처리방침 보기'를 탭할 때 표시됩니다.
 */
class PermissionsRationaleActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val pad = (24 * resources.displayMetrics.density).toInt()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B0E17"))
            setPadding(pad, pad * 2, pad, pad)
            gravity = Gravity.CENTER_VERTICAL
        }

        val titleView = TextView(this).apply {
            text = getString(R.string.health_rationale_title)
            setTextColor(Color.parseColor("#FC4C02"))
            textSize = 20f
            setPadding(0, 0, 0, pad / 2)
        }

        val bodyView = TextView(this).apply {
            text = getString(R.string.health_rationale_body)
            setTextColor(Color.parseColor("#F8FAFC"))
            textSize = 15f
            setLineSpacing(6f, 1.2f)
            setPadding(0, 0, 0, pad)
        }

        val okButton = Button(this).apply {
            text = getString(R.string.health_rationale_ok)
            setBackgroundColor(Color.parseColor("#FC4C02"))
            setTextColor(Color.WHITE)
            setOnClickListener { finish() }
        }

        container.addView(titleView)
        container.addView(bodyView)
        container.addView(okButton)
        setContentView(container)
    }
}
